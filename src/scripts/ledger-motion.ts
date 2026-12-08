// ============================================================
// 账本运动层 —— 揭示、章节尺、tooltip、回到顶部
// ------------------------------------------------------------
// 不用 GSAP、不用 Lenis：账本是用来"查"的，滚动必须跟手，
// 惯性滚动会让读数在眼前飘过去。
//
// 纪律：
//   · prefers-reduced-motion → 只做状态同步，不做动画
//   · 不改 DOM 内容，只加 class / style
//   · tooltip 与 details 在无 JS 时依然可用（details 是原生的）
// ============================================================

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

interface Ledger {
  destroy(): void;
}

let runtime: Ledger | null = null;

export function initLedger(): Ledger {
  runtime?.destroy();

  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) root.classList.add('d-motion');

  const cleanups: (() => void)[] = [];

  // ---------- 滚动揭示 ----------
  if (!reduce) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const el = en.target as HTMLElement;
          io.unobserve(el);
          el.animate(
            [
              { opacity: 0, transform: 'translate3d(0,22px,0)' },
              { opacity: 1, transform: 'translate3d(0,0,0)' },
            ],
            { duration: 760, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' },
          );
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.06 },
    );
    document.querySelectorAll<HTMLElement>('.lg-rise').forEach((el) => io.observe(el));
    cleanups.push(() => io.disconnect());
  }

  // ---------- 数字自增 ----------
  if (!reduce) {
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
          const dur = 1300;
          const step = (now: number) => {
            const p = clamp((now - start) / dur, 0, 1);
            el.textContent = (target * easeOutExpo(p)).toFixed(decimals);
            if (p < 1) requestAnimationFrame(step);
            else el.textContent = target.toFixed(decimals);
          };
          requestAnimationFrame(step);
        });
      },
      { threshold: 0.35 },
    );
    document.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => cio.observe(el));
    cleanups.push(() => cio.disconnect());
  }

  // ---------- 章节尺 ----------
  const hand = document.querySelector<HTMLElement>('[data-ledger-hand]');
  const marks = Array.from(document.querySelectorAll<HTMLElement>('[data-ledger-mark]'));
  const top = document.getElementById('lg-totop');

  const sections = marks
    .map((m) => {
      const id = m.dataset.ledgerMark;
      const el = id ? document.getElementById(id) : null;
      return el ? { mark: m, el } : null;
    })
    .filter((v): v is { mark: HTMLElement; el: HTMLElement } => v !== null);

  let tops: number[] = [];
  const measure = () => {
    tops = sections.map((s) => s.el.getBoundingClientRect().top + window.scrollY);
  };
  measure();

  const apply = () => {
    const y = window.scrollY;
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    const p = max > 0 ? clamp(y / max, 0, 1) : 0;

    hand?.style.setProperty('--p', String(p));
    top?.classList.toggle('is-on', y > window.innerHeight * 0.9);

    // 当前章节：检测带在视口 45% 处
    let active = 0;
    sections.forEach((s, i) => {
      if (y + window.innerHeight * 0.45 >= tops[i]) active = i;
    });
    sections.forEach((s, i) => {
      if (i === active) s.mark.setAttribute('aria-current', 'true');
      else s.mark.removeAttribute('aria-current');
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

  // 章节尺点击跳转
  const onRailClick = (e: Event) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-ledger-mark] button');
    if (!btn) return;
    const li = btn.closest<HTMLElement>('[data-ledger-mark]');
    const el = li?.dataset.ledgerMark ? document.getElementById(li.dataset.ledgerMark) : null;
    if (!el) return;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };
  document.querySelector('[data-ledger-mark]')?.closest('.lc-rail')
    ?.addEventListener('click', onRailClick);
  cleanups.push(() =>
    document.querySelector('[data-ledger-mark]')?.closest('.lc-rail')
      ?.removeEventListener('click', onRailClick),
  );

  top?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });

  // ---------- Tooltip（data-tip 委托，支持触屏） ----------
  const tip = document.getElementById('lg-tip');
  if (tip) {
    const show = (target: HTMLElement) => {
      const html = target.dataset.tip;
      if (!html) return;
      tip.innerHTML = html;
      tip.classList.add('is-on');
      tip.setAttribute('aria-hidden', 'false');
    };
    const move = (x: number, y: number) => {
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      tip.style.left = `${Math.max(12, Math.min(x + 16, window.innerWidth - w - 12))}px`;
      tip.style.top = `${Math.max(12, Math.min(y + 18, window.innerHeight - h - 12))}px`;
    };
    const hide = () => {
      tip.classList.remove('is-on');
      tip.setAttribute('aria-hidden', 'true');
    };

    const scope = document.getElementById('main');
    if (scope) {
      scope.addEventListener('pointerover', (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
        if (t) show(t);
      });
      scope.addEventListener('pointermove', (e) => {
        if (tip.classList.contains('is-on')) move(e.clientX, e.clientY);
      });
      scope.addEventListener('pointerout', (e) => {
        const t = (e.target as HTMLElement).closest('[data-tip]');
        // relatedTarget 是 EventTarget，可能是 null 或非元素节点（文本、document）
        const next = (e as PointerEvent).relatedTarget;
        const stillInside = next instanceof Element && next.closest('[data-tip]');
        if (t && !stillInside) hide();
      });
      scope.addEventListener('pointerdown', (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
        if (t) {
          show(t);
          move(e.clientX, e.clientY);
        } else hide();
      });
      window.addEventListener('scroll', hide, { passive: true });
      cleanups.push(() => window.removeEventListener('scroll', hide));
    }
  }

  // ---------- Escape 收起全部手风琴 ----------
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll<HTMLDetailsElement>('.lg-acc__item[open]').forEach((d) => d.removeAttribute('open'));
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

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

export function destroyLedger(): void {
  runtime?.destroy();
  runtime = null;
}
