// ============================================================
// 电影感运动引擎
// ------------------------------------------------------------
// 组成：
//   1. Lenis 全站惯性滚动（滚轮/触控板），与 ScrollTrigger 共用一个 ticker
//   2. 逐字拆分（保留 DOM 语义与完整可读串）
//   3. 首屏 pin + scrub：文字解体 / 背景推进 / 3D 镜头推进 / 遮幅闭合
//   4. 暗场 Kinetic Typography：两条反向巨字轨道 + 逐字揭示
//   5. 通用滚动揭示 + 作品视差 + 读数自增
//
// 纪律：
//   · prefers-reduced-motion → 完全不初始化，静态排版原样可读
//   · astro:before-swap → destroy()，取消 ticker / ScrollTrigger / Lenis
//   · astro:page-load → initCinema()，软导航回来后重新绑定
//   · 不劫持滚轮，不改 DOM 内容，只加 class 与 style
// ============================================================
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

interface CinemaAvatar {
  setCinema?(progress: number): void;
}

interface Runtime {
  destroy(): void;
}

let runtime: Runtime | null = null;

const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 逐字符拆分：保留 <em> 等内联结构，屏幕阅读器仍读到完整语句 */
function splitChars(root: HTMLElement): HTMLElement[] {
  if (root.dataset.splitReady === '1') {
    return Array.from(root.querySelectorAll<HTMLElement>('.k-char'));
  }
  root.dataset.splitReady = '1';

  const full = (root.textContent || '').replace(/\s+/g, ' ').trim();
  root.setAttribute('aria-label', full);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  const chars: HTMLElement[] = [];
  let index = 0;
  for (const node of nodes) {
    const raw = node.nodeValue || '';
    if (!raw.trim()) continue;
    const frag = document.createDocumentFragment();
    for (const ch of Array.from(raw.replace(/\s+/g, ' '))) {
      const span = document.createElement('span');
      span.className = 'k-char' + (/\s/.test(ch) ? ' k-char--space' : '');
      span.setAttribute('aria-hidden', 'true');
      span.textContent = /\s/.test(ch) ? '\u00a0' : ch;
      span.style.setProperty('--ci', String(index++));
      frag.appendChild(span);
      chars.push(span);
    }
    node.parentNode?.replaceChild(frag, node);
  }
  return chars;
}

function avatar(): CinemaAvatar | null {
  return (window as unknown as { __ORIN_AVATAR__?: CinemaAvatar }).__ORIN_AVATAR__ ?? null;
}

export function initCinema(): void {
  destroyCinema();
  if (reduceMotion()) return;

  const hero = document.querySelector<HTMLElement>('.hh');
  if (!hero) return;

  document.documentElement.classList.add('js-motion');

  // ---------- Lenis ----------
  const lenis = new Lenis({
    duration: 1.15,
    easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.92,
    touchMultiplier: 1.25,
    anchors: { offset: -88 },
  });
  lenis.on('scroll', ScrollTrigger.update);
  // 调试钩子：与 __ORIN_AVATAR__ 一致，便于控制台检查滚动状态
  (window as unknown as { __ORIN_LENIS__?: Lenis }).__ORIN_LENIS__ = lenis;
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const ctx = gsap.context(() => {
    // ---------- 拆分所有声明了 data-split 的标题 ----------
    const splitMap = new Map<HTMLElement, HTMLElement[]>();
    document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
      splitMap.set(el, splitChars(el));
    });

    const heroChars = Array.from(
      hero.querySelectorAll<HTMLElement>('[data-split] .k-char'),
    );
    const heroBits = Array.from(
      hero.querySelectorAll<HTMLElement>('[data-hero-in]'),
    );

    // ---------- 入场：不是 fade，是"逐字排印" ----------
    const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
    intro
      .fromTo(
        heroChars,
        // CSS 用 translate3d(...108%...) 做无 JS 初始态；GSAP 会把它解析成
        // y 的 px 值，必须显式归零，否则 yPercent 归零后仍残留 108% 的位移。
        { opacity: 0, y: 0, yPercent: 108, rotateX: -58 },
        { opacity: 1, y: 0, yPercent: 0, rotateX: 0, duration: 1.35, stagger: 0.026 },
        0.12,
      )
      .fromTo(
        heroBits,
        { opacity: 0, y: 26, filter: 'blur(7px)' },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 1.05,
          stagger: 0.09,
        },
        0.5,
      );

    // ---------- 首屏：pin + scrub 长镜头 ----------
    // 关键：scrub 时间轴必须等入场结束再创建。
    // 否则它会把"入场前"的字符态（位移 108%、透明 0）当作起点，
    // 每帧覆盖入场动画，标题就永远藏在裁切容器里。
    const figure = hero.querySelector<HTMLElement>('.hh__figure');
    const masthead = hero.querySelector<HTMLElement>('.hh__masthead');
    const bottom = hero.querySelector<HTMLElement>('.hh__bottom');

    const mm = gsap.matchMedia();
    const mountHeroScrub = () => {
      // 只在桌面 pin：平板/手机的首屏比视口高，pin 会把图注和底部条切掉
      mm.add('(min-width: 1024px)', () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: hero,
            start: 'top top',
            end: '+=95%',
            pin: true,
            anticipatePin: 1,
            scrub: 0.75,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              const p = self.progress;
              hero.style.setProperty('--hero-p', p.toFixed(4));
              avatar()?.setCinema?.(p);
            },
          },
        });

        tl.to(
          heroChars,
          {
            y: 0,
            yPercent: -122,
            rotateX: 54,
            opacity: 0,
            stagger: { each: 0.012, from: 'end' },
            ease: 'none',
          },
          0.04,
        )
          .to(
            [masthead, bottom].filter(Boolean),
            { opacity: 0, y: -18, ease: 'none' },
            0,
          )
          .to(
            figure,
            { yPercent: -16, scale: 0.93, opacity: 0.22, ease: 'none' },
            0.1,
          );

        return () => {
          hero.style.setProperty('--hero-p', '0');
          avatar()?.setCinema?.(0);
        };
      });

      // 移动端不 pin：只推背景 + 镜头，保证首屏能顺利划走
      mm.add('(max-width: 1023px)', () => {
        const st = ScrollTrigger.create({
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          onUpdate: (self) => {
            const p = self.progress;
            hero.style.setProperty('--hero-p', (p * 0.6).toFixed(4));
            avatar()?.setCinema?.(p * 0.6);
          },
        });
        return () => st.kill();
      });

      ScrollTrigger.refresh();
    };

    intro.eventCallback('onComplete', () => {
      // 把入场终点写死，scrub 才从"已经排好版"的状态接管
      gsap.set(heroChars, { opacity: 1, y: 0, yPercent: 0, rotateX: 0 });
      gsap.set(heroBits, { opacity: 1, y: 0, filter: 'blur(0px)' });
      ctx.add(() => mountHeroScrub());
    });

    // ---------- 暗场 Kinetic Typography ----------
    const interlude = document.querySelector<HTMLElement>('[data-interlude]');
    if (interlude) {
      interlude.querySelectorAll<HTMLElement>('[data-split]').forEach((statement) => {
        const chars = splitMap.get(statement) || [];
        if (!chars.length) return;
        gsap.fromTo(
          chars,
          { opacity: 0, y: 0, yPercent: 108, rotateX: -58 },
          {
            opacity: 1,
            y: 0,
            yPercent: 0,
            rotateX: 0,
            duration: 1.05,
            stagger: { each: 0.038, from: 'random' },
            ease: 'expo.out',
            scrollTrigger: {
              trigger: statement,
              start: 'top 86%',
              once: true,
            },
          },
        );
      });

      // 两条巨字轨道反向运动：横移量与滚动进度绑定
      const railA = interlude.querySelector<HTMLElement>('[data-rail="a"]');
      const railB = interlude.querySelector<HTMLElement>('[data-rail="b"]');
      const glow = interlude.querySelector<HTMLElement>('.ci__glow');
      const railST = {
        trigger: interlude,
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1,
      };
      if (railA) {
        gsap.fromTo(
          railA,
          { xPercent: 6 },
          { xPercent: -38, ease: 'none', scrollTrigger: railST },
        );
      }
      if (railB) {
        gsap.fromTo(
          railB,
          { xPercent: -30 },
          { xPercent: 8, ease: 'none', scrollTrigger: railST },
        );
      }
      if (glow) {
        gsap.fromTo(
          glow,
          { xPercent: -34, yPercent: 10 },
          { xPercent: 34, yPercent: -10, ease: 'none', scrollTrigger: railST },
        );
      }
    }

    // ---------- 通用滚动揭示 ----------
    document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
      if (hero.contains(el)) return;
      const children = el.hasAttribute('data-reveal-children')
        ? Array.from(el.children)
        : [];
      if (children.length) {
        gsap.fromTo(
          children,
          { opacity: 0, y: 34, filter: 'blur(6px)' },
          {
            opacity: 1,
            y: 0,
            filter: 'blur(0px)',
            duration: 1.02,
            stagger: 0.085,
            ease: 'expo.out',
            scrollTrigger: { trigger: el, start: 'top 86%', once: true },
          },
        );
        gsap.set(el, { opacity: 1, y: 0, filter: 'blur(0px)' });
      } else {
        gsap.to(el, {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          clipPath: 'inset(0 0 0% 0)',
          duration: 1.02,
          ease: 'expo.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        });
      }
    });

    // ---------- 作品：分层视差 + 幽灵编号 + 进度 ----------
    const list = document.querySelector<HTMLElement>('[data-works-list]');
    if (list) {
      const bar = document.querySelector<HTMLElement>('[data-works-progress]');
      if (bar) {
        gsap.fromTo(
          bar,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: list,
              start: 'top 80%',
              end: 'bottom 70%',
              scrub: 0.6,
            },
          },
        );
      }

      document.querySelectorAll<HTMLElement>('[data-work-item]').forEach((item) => {
        const st = {
          trigger: item,
          start: 'top bottom',
          end: 'bottom top',
          scrub: 0.8,
        };
        const img = item.querySelector<HTMLElement>('.wk__figure img');
        const ghost = item.querySelector<HTMLElement>('.wk__ghost');
        const info = item.querySelector<HTMLElement>('.wk__info');
        if (img) {
          gsap.fromTo(
            img,
            { yPercent: -8, scale: 1.14 },
            { yPercent: 8, scale: 1.02, ease: 'none', scrollTrigger: st },
          );
        }
        if (ghost) {
          gsap.fromTo(
            ghost,
            { xPercent: 16, opacity: 0.18 },
            { xPercent: -22, opacity: 1, ease: 'none', scrollTrigger: st },
          );
        }
        if (info) {
          gsap.fromTo(
            info,
            { y: 42, opacity: 0.35, filter: 'blur(5px)' },
            {
              y: -26,
              opacity: 1,
              filter: 'blur(0px)',
              ease: 'none',
              scrollTrigger: st,
            },
          );
        }
      });
    }

    // ---------- 阅读：数字自增 ----------
    document.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
      const target = Number(el.dataset.count);
      if (!Number.isFinite(target)) return;
      const proxy = { v: 0 };
      gsap.to(proxy, {
        v: target,
        duration: 1.7,
        ease: 'power2.out',
        snap: { v: 1 },
        onUpdate: () => {
          el.textContent = String(Math.round(proxy.v));
        },
        scrollTrigger: { trigger: el, start: 'top 92%', once: true },
      });
    });
  });

  // 图片是懒加载的：等首屏资源稳定后重算所有触发点
  const refresh = () => ScrollTrigger.refresh();
  window.addEventListener('load', refresh, { once: true });
  const refreshTimer = window.setTimeout(refresh, 900);

  runtime = {
    destroy() {
      window.clearTimeout(refreshTimer);
      window.removeEventListener('load', refresh);
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
      delete (window as unknown as { __ORIN_LENIS__?: Lenis }).__ORIN_LENIS__;
      document.documentElement.classList.remove('js-motion');
      hero.style.removeProperty('--hero-p');
    },
  };

  ScrollTrigger.refresh();
}

export function destroyCinema(): void {
  runtime?.destroy();
  runtime = null;
}

// Astro ClientRouter 生命周期：换页前销毁，页面就绪后重建
document.addEventListener('astro:page-load', () => {
  window.requestAnimationFrame(() => initCinema());
});
document.addEventListener('astro:before-swap', destroyCinema);
