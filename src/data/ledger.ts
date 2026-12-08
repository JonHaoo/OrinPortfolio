// ============================================================
// 《阅读账本》内容源
// ------------------------------------------------------------
// 这一页的所有文案与派生数字都在这里，组件只负责排版。
//
// 纪律（沿用旧页的诚实口径，一条不改）：
//   · 数字全部来自 src/data/weread.json，不手写任何读数
//   · "事实 / 推断 / 自述"三层必须分开标注，不做人格断言
//   · 2026 是进行中：不能与完整年度直接比较，图表上必须标出来
//   · 微信读书不提供逐年分类数据 → 只做"总体 vs 2026"两个口径的占比对比，不虚构趋势
//   · 听书专辑单独列出，不混进书籍榜
// ============================================================
import { WEREAD as W } from './reading';

const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : import.meta.env.BASE_URL + '/';

// ---------- 章节 ----------

export interface LedgerChapter {
  id: string;
  no: string;
  zh: string;
  en: string;
}

export const LEDGER_CHAPTERS: LedgerChapter[] = [
  { id: 'ledger', no: '01', zh: '总账', en: 'The Ledger' },
  { id: 'trajectory', no: '02', zh: '轨迹', en: 'The Trajectory' },
  { id: 'mind', no: '03', zh: '心智', en: 'The Mind' },
  { id: 'shelf', no: '04', zh: '书架', en: 'The Shelf' },
  { id: 'colophon', no: '∎', zh: '尾声', en: 'Colophon' },
];

export const LEDGER_NAV = [
  { label: '首页', href: `${BASE_URL}` },
  { label: '阅读', href: `${BASE_URL}reading/`, current: true },
  { label: '研发 SOP', href: `${BASE_URL}workflow/` },
  { label: '设计 SOP', href: `${BASE_URL}design-sop/` },
  { label: '短剧 SOP', href: `${BASE_URL}drama-sop/` },
  { label: '提示词库', href: `${BASE_URL}prompts/` },
];

// ---------- 派生：基础 ----------

const t = W.totals;
const y = W.y2026;

export const AS_OF = W.asOf;
export const AS_OF_MONTH = Number(W.asOf.slice(5, 7));
const REGISTERED = W.registered;

/** 折合成整天数：让"1288.5 小时"有体感 */
export const DAYS_WHOLE = Math.round(t.hours / 24);

/** 读过之书平均笔记数 */
const NOTE_AVG = (t.notes / t.booksRead).toFixed(1);

// ---------- 01 总账 ----------

export const LEDGER_HEAD = {
  title: '阅读账本',
  lead: `从 ${REGISTERED.slice(0, 4)} 年到 ${AS_OF.slice(0, 4)} 年，八年。${t.hours} 小时、${t.booksRead} 本、${t.notes} 条笔记——这是好奇心留下的全部凭证。`,
};

export const TOTALS = [
  { value: t.hours, decimals: 1, unit: '小时', label: '累计阅读时长', note: `约 ${DAYS_WHOLE} 个整天` },
  { value: t.booksRead, decimals: 0, unit: '本', label: '读过的书', note: `读完 ${t.booksFinished} 本 · 读完率 ${t.finishedRatePct}%` },
  { value: t.notes, decimals: 0, unit: '条', label: '划线与笔记', note: `平均 ${NOTE_AVG} 条 / 本` },
  { value: t.readDays, decimals: 0, unit: '天', label: '有阅读的日子', note: `读过 ${t.authors} 位作者` },
];

export const IN_PROGRESS = {
  tag: '进行中',
  title: '2026',
  scope: `1–${AS_OF_MONTH} 月`,
  stats: [
    { value: y.hours, decimals: 1, unit: '小时', label: '阅读时长' },
    { value: y.booksRead, decimals: 0, unit: '本', label: '读过' },
    { value: y.booksFinished, decimals: 0, unit: '本', label: '读完' },
    { value: y.readDays, decimals: 0, unit: '天', label: '阅读天数' },
    { value: y.notes, decimals: 0, unit: '条', label: '笔记' },
    { value: y.dailyAvgMin, decimals: 1, unit: '分钟', label: '日均阅读' },
  ],
  foot: [
    { label: '日均同比', value: `${y.yoyDailyPct}%`, down: y.yoyDailyPct < 0 },
    { label: '听书', value: `${y.listenHours}h` },
  ],
};

// ---------- 02 轨迹 ----------

const yearsMax = Math.max(...W.years.map((v) => v.hours));
/** 完整年度里的峰值（2026 进行中，不参与"峰值"判定） */
export const PEAK_YEAR = W.years
  .filter((v) => !v.ongoing)
  .reduce((a, b) => (b.hours > a.hours ? b : a));

export const YEARS = W.years.map((v, i) => {
  const prev = i > 0 ? W.years[i - 1].hours : null;
  let delta: string | null = null;
  if (prev !== null && !v.ongoing && v.hours > 1 && prev > 1) {
    const pct = Math.round(((v.hours - prev) / prev) * 100);
    delta = `${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return {
    year: v.year,
    hours: v.hours,
    ongoing: !!v.ongoing,
    isPeak: v.year === PEAK_YEAR.year,
    isFlat: v.hours <= 1,
    v: v.hours / yearsMax,
    delta,
  };
});

const monthsMax = Math.max(...W.months2026.map((m) => m.hours));
/** 已发生月份里的前三名 */
const hotMonths = new Set(
  [...W.months2026]
    .filter((m) => m.m <= AS_OF_MONTH)
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 3)
    .map((m) => m.m),
);

export const MONTHS = W.months2026.map((m) => ({
  m: m.m,
  hours: m.hours,
  future: m.m > AS_OF_MONTH,
  hot: hotMonths.has(m.m),
  v: m.hours / monthsMax,
}));

// 逐日：2026-01-01 是周四，周一为首行
const startDate = new Date(2026, 0, 1);
const firstWeekday = (startDate.getDay() + 6) % 7;
const [asOfY, asOfM, asOfD] = W.asOf.split('-').map(Number);
const asOfIndex = Math.round(
  (new Date(asOfY, asOfM - 1, asOfD).getTime() - startDate.getTime()) / 86400000,
);
export const DAYS = W.days2026;
export const DAYS_MAX = Math.max(...DAYS, 1);
export const FIRST_WEEKDAY = firstWeekday;
export const AS_OF_INDEX = asOfIndex;
export const PEAK_DAY_INDEX = DAYS.indexOf(Math.max(...DAYS));
export const PEAK_DAY = (() => {
  const d = new Date(2026, 0, 1 + PEAK_DAY_INDEX);
  return { month: d.getMonth() + 1, date: d.getDate(), minutes: DAYS[PEAK_DAY_INDEX] };
})();

/** 2026 年内最长连续阅读天数（只算到快照日） */
export const BEST_STREAK = (() => {
  let cur = 0;
  let best = 0;
  for (let i = 0; i <= asOfIndex; i++) {
    if (DAYS[i] > 0) {
      cur++;
      best = Math.max(best, cur);
    } else cur = 0;
  }
  return best;
})();

/** 活跃率：按已过去的天数算，不按 365 算（否则进行中的年份永远显得很差） */
export const ACTIVE_RATE = Math.round((y.readDays / (asOfIndex + 1)) * 100);

/** 强度分级（分钟）：0 / <15 / 15–29 / 30–59 / ≥60 */
export const dayLevel = (m: number) => (m <= 0 ? 0 : m < 15 ? 1 : m < 30 ? 2 : m < 60 ? 3 : 4);

export const fmtMinutes = (m: number) => {
  if (m <= 0) return '0 分钟';
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0 ? `${h} 小时 ${String(mm).padStart(2, '0')} 分` : `${m} 分钟`;
};

// 24 小时
const h24 = W.hours24;
const h24Max = Math.max(...h24);
const sorted24 = [...h24].sort((a, b) => b - a);
const second24 = sorted24.find((v) => v !== h24Max) ?? 0;
export const PEAK_HOUR = h24.indexOf(h24Max);
export const SECOND_HOUR = h24.indexOf(second24);
export const HOURS = h24.map((v, h) => ({
  h,
  v,
  ratio: v / h24Max,
  isPeak: v === h24Max,
  isSecond: v === second24 && v !== h24Max,
  isZero: v === 0,
}));
export const hourRange = (h: number) =>
  `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`;

// ---------- 03 心智 ----------

const totalHours = t.hours;
const hours2026Total = W.cats.reduce((s, c) => s + c.hours2026, 0);
const shareMax = Math.max(
  ...W.cats.map((c) => Math.round((c.hours / totalHours) * 100)),
  ...W.cats.map((c) => Math.round((c.hours2026 / hours2026Total) * 100)),
);

export const CATEGORIES = W.cats.map((c) => {
  const share = Math.round((c.hours / totalHours) * 100);
  const share26 = c.hours2026 > 0 ? Math.round((c.hours2026 / hours2026Total) * 100) : 0;
  return {
    name: c.name,
    hours: c.hours,
    books: c.books,
    hours2026: c.hours2026,
    books2026: c.books2026,
    share,
    share26,
    w: (share / shareMax) * 100,
    w26: (share26 / shareMax) * 100,
    books26: c.books2026 > 0
      ? W.finished2026.filter((b) => (b.category || '').split('-')[0] === c.name)
      : [],
  };
});

/** 分类色标：只给最大的五类，其余走墨色。灯色不参与——灯色只给"最"。 */
export function catTone(name: string): string {
  const map: Record<string, string> = {
    个人成长: 'var(--d-lamp)',
    心理: 'var(--d-lamp-soft)',
    经济理财: 'var(--d-lamp-deep)',
  };
  return map[name] ?? 'color-mix(in srgb, currentColor 62%, transparent)';
}

const authorMax = Math.max(...W.authors.map((a) => a.minutes));
export const AUTHORS = W.authors.map((a, i) => ({
  rank: i + 1,
  name: a.name,
  books: a.books,
  minutes: a.minutes,
  hours: (() => {
    const h = Math.floor(a.minutes / 60);
    const m = a.minutes % 60;
    return m > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${h}h`;
  })(),
  w: Math.max((a.minutes / authorMax) * 100, 2),
}));

const pubMax = Math.max(...W.publishers.map((p) => p.count));
export const PUBLISHERS = W.publishers.map((p) => ({
  name: p.name,
  count: p.count,
  w: Math.max((p.count / pubMax) * 100, 3),
}));

const LONGEST_BOOKS = W.longest.filter((b) => !b.audio);
export const LONGEST_AUDIO = W.longest.find((b) => b.audio) ?? null;
const longestMax = Math.max(...LONGEST_BOOKS.map((b) => b.hours));
export const LONGEST = LONGEST_BOOKS.map((b, i) => ({
  rank: i + 1,
  title: b.title,
  author: b.author,
  hours: b.hours,
  finished: b.finished,
  deepLink: b.deepLink,
  // 数据里 cover 是 string | { src, w, h }：空串表示没有封面
  cover: typeof b.cover === 'object' && b.cover.src ? b.cover : null,
  w: (b.hours / longestMax) * 100,
}));

// ---------- 04 书架 ----------

const growthNames = ['个人成长', '心理', '经济理财'];
const GROWTH_SHARE = Math.round(
  (W.cats.filter((c) => growthNames.includes(c.name)).reduce((s, c) => s + c.hours, 0) / totalHours) * 100,
);
const computerTotal = W.cats.find((c) => c.name === '计算机')?.hours ?? 0;
const COMPUTER_SHARE = Math.round((computerTotal / totalHours) * 100);
const computerYear = W.cats.find((c) => c.name === '计算机')?.hours2026 ?? 0;
const COMPUTER_SHARE_26 = Math.round((computerYear / hours2026Total) * 100);

const hourPeaks = h24
  .map((v, h) => ({ hour: h, v }))
  .sort((a, b) => b.v - a.v)
  .slice(0, 2);
const zhHour = (h: number) => `${String(h).padStart(2, '0')}–${String((h + 1) % 24).padStart(2, '0')} 点`;

const challengeCount = W.medals.find((m) => m.name === '21天阅读挑战')?.count ?? 0;
const longestStreak = W.medals.find((m) => m.name === '连续阅读')?.levels.slice(-1)[0] ?? 0;
const dayMilestone = W.medals.find((m) => m.name === '阅读天数')?.levels.slice(-1)[0] ?? 0;

/** 三层观察：事实 / 推断 / 自述。分层是这个页面最诚实的部分。 */
// 句子里用 **…** 标出要强调的数字或判断，渲染时转成 <b>。
// 不用 JSX：数据层是 .ts，保持纯数据，组件负责排版。
export const OBSERVATIONS = [
  {
    key: 'fact',
    label: '数据事实',
    en: 'Fact',
    items: [
      `成长 + 心理 + 经济理财占 **${GROWTH_SHARE}%** 时长——阅读结构以提升与方法论为绝对主线。`,
      '《津巴多普通心理学》《社会性动物》两本心理学著作都进入总阅读时长前四。',
      `计算机类时长占比从总体的 **${COMPUTER_SHARE}%** 升至 2026 年分类统计的 **${COMPUTER_SHARE_26}%**。`,
      `**${t.notes} 条笔记**，读过之书平均 ${NOTE_AVG} 条/本——划线之外有持续的文字加工。`,
      `阅读高峰为 **${zhHour(hourPeaks[0].hour)}** 与 **${zhHour(hourPeaks[1].hour)}**；2026 年报告记录听书 ${y.listenHours} 小时。`,
      `21 天挑战达成 **${challengeCount} 次**、连续阅读勋章最高 **${longestStreak} 天**、阅读天数勋章达到 **${dayMilestone} 天**。`,
    ],
  },
  {
    key: 'infer',
    label: '数据推断',
    en: 'Inference',
    items: [
      '阅读结构更像**「目标驱动」**而非随性消遣——高挑战完成率与高笔记密度与之一致。',
      '心理学底子**偏科班**——教科书通读记录支持这个判断，深度未经逐章验证。',
      'AI 书单的密集出现**与其职业转型方向同步**——时间相关性明显，因果未证实。',
    ],
  },
  {
    key: 'voice',
    label: '个人自述',
    en: 'Voice',
    quote: '白天啃方法论，深夜在散文里喘口气；把阅读当输入端口，把笔记当处理流水线，把自己当迭代对象。',
  },
] as const;

/** 把 **强调** 切成片段：[{ t: 文本, b: 是否强调 }] */
export function emphasis(text: string): { t: string; b: boolean }[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((seg) => {
    const b = seg.startsWith('**') && seg.endsWith('**');
    return { t: b ? seg.slice(2, -2) : seg, b };
  });
}

interface ShelfBook {
  title: string;
  author: string;
  category: string;
  month: number;
  cover: { src: string; w: number; h: number } | null;
  tone: string;
}

const toShelf = (b: (typeof W.finished2026)[number]): ShelfBook => ({
  title: b.title,
  author: b.author,
  category: b.category,
  month: b.month,
  cover: b.cover && b.cover.src ? b.cover : null,
  tone: catTone((b.category || '').split('-')[0]),
});

export const SHELF_2026 = W.finished2026.map(toShelf);
export const SHELF_2025 = W.finished2025h2.map(toShelf);

export const BESTS = W.bests;

export const MEDAL_HERO = W.medals.find((m) => m.name === '21天阅读挑战') ?? W.medals[0];
export const MEDALS = W.medals.filter((m) => m.name !== '21天阅读挑战');

// ---------- 尾声 ----------

export const COLOPHON = {
  back: '回到首页',
};

export { BASE_URL };
