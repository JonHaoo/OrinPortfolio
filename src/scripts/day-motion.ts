// ============================================================
// 运动层 —— 揭示、逐词排印、时刻尺、时段切换
// ------------------------------------------------------------
// 与 v2 的 cinema.ts 彻底分家：不用 Lenis，不用 pin。
// 理由：这一版的概念是"滚动 = 时间"，滚轮必须保持原生手感，
// 任何惯性接管都会让"时间流逝"变得不跟手。
//
// 组成：
//   1. 逐词拆分（保留语义，aria-label 给屏幕阅读器）
//   2. 滚动揭示（IntersectionObserver，一次性）
//   3. 时刻尺：指针跟随小时数；刻度长度 = 真实阅读时长
//   4. body[data-phase]：夜 / 昼 / 暮，驱动文字反色
//   5. 数字自增
//
// 纪律：
//   · prefers-reduced-motion → 只做状态同步，不做动画
//   · 不改 DOM 内容，只加 class / style / aria
// ============================================================

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** 按词拆分：英文按空格，中文按字。保留 <em> 等内联结构。 */
function splitWords(root: HTMLElement): HTMLElement[] {
  if (root.dataset.splitReady === '1') {
    return Array.from(root.querySelectorAll<HTMLElement>('.d-word'));
  }
  root.dataset.splitReady = '1';
  root.setAttribute('aria-label', (root.textContent || '').replace(/\s+/g, ' ').trim());

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  const words: HTMLElement[] = [];
  let index = 0;
  for (const node of nodes) {
    const raw = node.nodeValue || '';
    if (!raw.trim()) continue;
    // 拉丁按词、中文按字：中文没有空格，按字拆才看得出"排印"的过程
    const tokens = raw.match(/[\u4e00-\u9fff]|[^\s\u4e00-\u9fff]+|\s+/g) || [];
    const frag = document.createDocumentFragment();
    for (const tk of tokens) {
      if (/^\s+$/.test(tk)) {
        frag.appendChild(document.createTextNode(' '));
        continue;
      }
      const span = document.createElement('span');
      span.className = 'd-word';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = tk;
      span.style.setProperty('--wi', String(index++));
      frag.appendChild(span);
      words.push(span);
    }
    node.parentNode?.replaceChild(frag, node);
  }
  return words;
}

/** 用 WAAPI 做一次揭示：不用 GSAP，页面不需要 70KB 的时间轴引擎 */
function rise(el: HTMLElement, delay = 0) {
  const line = el.dataset.rise === 'line';
  el.animate(
    line
      ? [{ clipPath: 'inset(0 0 102% 0)' }, { clipPath: 'inset(0 0 -12% 0)' }]
      : [
          { opacity: 0, transform: 'translate3d(0,28px,0)' },
          { opacity: 1, transform: 'translate3d(0,0,0)' },
        ],
    {
      duration: 900,
      delay,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'forwards',
    },
  );
}

function riseWords(words: HTMLElement[], base = 0) {
  words.forEach((w, i) => {
    w.animate(
      [
        { opacity: 0, transform: 'translate3d(0,0.9em,0)' },
        { opacity: 1, transform: 'translate3d(0,0,0)' },
      ],
      {
        duration: 1000,
        delay: base + Math.min(i, 26) * 26,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards',
      },
    );
  });
}

interface Motion {
  destroy(): void;
}

let runtime: Motion | null = null;

export function initMotion(chapters: { id: string; hour: number }[]): Motion {
  runtime?.destroy();

  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) root.classList.add('d-motion');

  const cleanups: (() => void)[] = [];

  // ---------- 逐词拆分 ----------
  const splitMap = new Map<HTMLElement, HTMLElement[]>();
  document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
    if (!reduce) splitMap.set(el, splitWords(el));
  });

  // 首屏标题由 CSS 动画驱动（见 base.css），不交给滚动揭示——
  // 否则 IntersectionObserver 的回调时机会让标题在首屏"卡住"。
  const isHero = (el: HTMLElement) => el.dataset.split === 'hero';

  // ---------- 揭示 ----------
  if (!reduce) {
    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting || seen.has(en.target)) return;
          seen.add(en.target);
          const el = en.target as HTMLElement;
          io.unobserve(el);

          if (el.hasAttribute('data-split')) {
            riseWords(splitMap.get(el) || []);
            return;
          }
          if (el.hasAttribute('data-rise-children')) {
            Array.from(el.children).forEach((c, i) => rise(c as HTMLElement, i * 70));
            return;
          }
          rise(el);
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.08 },
    );

    document
      .querySelectorAll<HTMLElement>('[data-split], [data-rise]')
      .forEach((el) => { if (!isHero(el)) io.observe(el); });
    cleanups.push(() => io.disconnect());
  }

  // ---------- 数字自增 ----------
  if (!reduce) {
    const counts = document.querySelectorAll<HTMLElement>('[data-count]');
    const cio = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const el = en.target as HTMLElement;
          cio.unobserve(el);
          const target = Number(el.dataset.count);
          const decimals = Number(el.dataset.decimals || 0);
          if (!Number.isFinite(target)) return;
          const start = performance.now();
          const dur = 1500;
          const step = (now: number) => {
            const p = clamp((now - start) / dur, 0, 1);
            const v = target * easeOutExpo(p);
            el.textContent = v.toFixed(decimals);
            if (p < 1) requestAnimationFrame(step);
            else el.textContent = target.toFixed(decimals);
          };
          requestAnimationFrame(step);
        });
      },
      { threshold: 0.4 },
    );
    counts.forEach((c) => cio.observe(c));
    cleanups.push(() => cio.disconnect());
  }

  // ---------- 时刻尺 + 时段 ----------
  const rail = document.querySelector<HTMLElement>('[data-rail]');
  const hand = document.querySelector<HTMLElement>('[data-rail-hand]');
  const clock = document.querySelector<HTMLElement>('[data-clock]');
  const phaseLabel = document.querySelector<HTMLElement>('[data-phase-label]');
  const marks = Array.from(document.querySelectorAll<HTMLElement>('[data-rail-mark]'));

  let tops: number[] = [];
  const hours = chapters.map((c) => c.hour);
  hours.push(24);

  const measure = () => {
    tops = chapters.map((c) => {
      const el = document.getElementById(c.id);
      if (!el) return 0;
      return el.getBoundingClientRect().top + window.scrollY;
    });
    tops.push(document.documentElement.scrollHeight - window.innerHeight);
  };
  measure();

  const hourAt = (y: number) => {
    if (!tops.length) return 0;
    for (let i = 0; i < tops.length - 1; i++) {
      const a = tops[i];
      const b = tops[i + 1];
      if (y >= a && y <= b) {
        return lerp(hours[i], hours[i + 1], b > a ? (y - a) / (b - a) : 0);
      }
    }
    return y > (tops[tops.length - 1] ?? 0) ? 24 : 0;
  };

  const fmt = (h: number) => {
    const hh = Math.floor(h) % 24;
    const mm = Math.floor((h - Math.floor(h)) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  let shown = -1;
  const apply = () => {
    const y = window.scrollY;
    const h = hourAt(y);

    // 时段边界跟着天空走，不跟章节走：
    //   夜 < 6:00 · 昼 6:00–18:30 · 暮 > 18:30
    // 换色点定在 18:30：这是天色里深字与浅字各自达标的分界
    // （实测 18.2h 深字 6.18:1，18.6h 浅字 5.40:1），两侧都过 4.5:1。
    const phase = h < 6 ? 'night' : h < 18.5 ? 'day' : 'dusk';
    if (document.body.dataset.phase !== phase) {
      document.body.dataset.phase = phase;
      if (phaseLabel) {
        phaseLabel.textContent =
          phase === 'night' ? '深夜' : phase === 'day' ? '白昼' : '黄昏';
      }
    }

    if (clock && Math.abs(h - shown) > 0.02) {
      shown = h;
      clock.textContent = fmt(h);
    }

    // 指针位置：0 → 0%，24 → 100%
    if (hand) hand.style.setProperty('--p', String(clamp(h / 24, 0, 1)));

    // 当前章节高亮
    let active = 0;
    for (let i = 0; i < tops.length - 1; i++) {
      if (y >= tops[i] - window.innerHeight * 0.45) active = i;
    }
    marks.forEach((m, i) => {
      if (i === active) m.setAttribute('aria-current', 'true');
      else m.removeAttribute('aria-current');
    });
  };

  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      apply();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  apply();
  cleanups.push(() => window.removeEventListener('scroll', onScroll));

  // 时刻尺可点击：跳到对应章节
  const railClick = (e: Event) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-rail-mark]');
    if (!t) return;
    const id = t.dataset.railMark;
    const el = id ? document.getElementById(id) : null;
    if (!el) return;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };
  rail?.addEventListener('click', railClick);
  cleanups.push(() => rail?.removeEventListener('click', railClick));

  // 图片与字体加载完会改变高度，重测一次
  const remeasure = () => {
    measure();
    apply();
  };
  window.addEventListener('load', remeasure, { once: true });
  const timer = window.setTimeout(remeasure, 700);
  cleanups.push(() => {
    window.removeEventListener('load', remeasure);
    window.clearTimeout(timer);
  });

  runtime = {
    destroy() {
      cleanups.forEach((fn) => fn());
      cleanups.length = 0;
      root.classList.remove('d-motion');
    },
  };
  return runtime;
}

export function destroyMotion(): void {
  runtime?.destroy();
  runtime = null;
}
