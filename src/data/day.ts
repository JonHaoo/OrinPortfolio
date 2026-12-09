// ============================================================
// 《一天》首页内容源
// ------------------------------------------------------------
// 全部文案集中在这里，组件只负责排版。
// 来源：
//   · 结构与措辞取自用户的个人内容文档（ai_personal_portfolio.md）
//   · 作品与阅读数据取自站内真实数据（works.ts / weread.json）
//   · 姓名与联系方式沿用站内既有真实信息
// 页面按"一天 24 小时"推进：每个 beat 有自己的钟点。
// ============================================================
import { WEREAD } from './reading';

/** 一天的八个节拍。hour 同时驱动天空、时刻尺与粒子形态。 */
export interface Beat {
  id: string;
  /** 钟点（0–24），决定这一章开始时的时刻 */
  hour: number;
  /** 时刻尺上的标签 */
  label: string;
}

export const BEATS: Beat[] = [
  { id: 'prologue', hour: 0, label: '序' },
  { id: 'thinking', hour: 3, label: '想' },
  { id: 'making', hour: 6, label: '造' },
  { id: 'method', hour: 13, label: '法' },
  { id: 'dusk', hour: 17, label: '暮' },
  { id: 'reading', hour: 20, label: '读' },
  { id: 'questions', hour: 22, label: '问' },
  { id: 'contact', hour: 23, label: '联' },
];

// ---------- 00:00 序 ----------

export const PROLOGUE = {
  headline: ['Curious about the world.', 'Still figuring things out.'],
  lead:
    '当 AI 可以回答几乎所有问题，执行就不再稀缺；定义问题、划定边界、判断什么值得做才是。而这里记录的，是一个人怎么在技术变化里持续找到位置。',
};

// ---------- 03:00 想 ----------

interface FocusArea {
  no: string;
  en: string;
  zh: string;
  body: string;
  focus: string[];
}

export const THINKING = {
  eyebrow: '还在想',
  headline: 'Where curiosity meets practice.',
  lead: '关注技术本身，更关注它如何与真实业务需求发生连接。',
  areas: [
    {
      no: '01',
      en: 'Applied AI',
      zh: '场景与任务闭环',
      body: '聚焦 LLM、RAG、Agent 与 Tool Calling 在复杂任务中的落地——关注上下文理解、异常兜底与任务完成判定，而非单次问答。',
      focus: ['LLM Applications', 'RAG', 'AI Agents', 'Tool Calling'],
    },
    {
      no: '02',
      en: 'System Building',
      zh: '工程化与可靠性',
      body: '将模型、数据、工具、规则与工作流编排为可维护、可观测、可迭代的系统，跨越"能跑通"与"能稳定运行"的鸿沟。',
      focus: ['System Design', 'Workflow Orchestration', 'API Integration', 'Automation'],
    },
    {
      no: '03',
      en: 'Product & Business',
      zh: '问题定义与价值判断',
      body: '从真实场景与现有流程瓶颈出发，先判断问题是否值得解、AI 是否适合介入，再设计可落地的解决方案。',
      focus: ['Problem Discovery', 'Product Thinking', 'Business Workflow', 'Solution Design'],
    },
    {
      no: '04',
      en: 'Knowledge & Human-AI',
      zh: '人机协同与记忆',
      body: '探索长期记忆、知识关联、Spec 驱动的 AI Coding，以及多 Agent 与人类之间的高效协作与审核机制。',
      focus: ['Knowledge Systems', 'Agent Memory', 'AI Coding', 'Human-AI Collaboration'],
    },
  ] as FocusArea[],
};

// ---------- 06:00 造 ----------

export const MAKING = {
  eyebrow: '想法不稀缺',
  headline: ['Ideas are easy.', 'Making them work is the interesting part.'],
  lead: '想法并不稀缺，真正有价值的是让它经得起现实检验。这里展示问题拆解、架构取舍、失败复盘与实际验证，而不只是最终界面。',
  closing: 'Every project starts with a question. Every answer deserves to be tested.',
};

// ---------- 13:00 法 ----------

interface ProcessStep {
  no: string;
  stage: string;
  action: string;
  deliverable: string;
}

export const METHOD = {
  eyebrow: '从一个问题到能用的东西',
  headline: 'From a question to something that works.',
  lead: '先拆解问题与约束，再设计路径与实现。AI 负责加速信息处理、方案探索与代码执行；人类负责定义方向、做出关键权衡、设定边界并承担最终判断。',
  steps: [
    {
      no: '01',
      stage: 'Discover',
      action: '深入具体场景，观察现有流程瓶颈，确认问题成因与解决价值',
      deliverable: 'Problem Brief',
    },
    {
      no: '02',
      stage: 'Define',
      action: '界定目标用户、核心需求、系统边界与可量化的验收条件',
      deliverable: 'PRD / Spec',
    },
    {
      no: '03',
      stage: 'Design',
      action: '对比技术方案，设计系统架构、数据流、风控及成本策略',
      deliverable: 'System Architecture',
    },
    {
      no: '04',
      stage: 'Build',
      action: '通过工程实现与 AI 协作开发构建原型，把控模块接口与代码质量',
      deliverable: 'Working Prototype',
    },
    {
      no: '05',
      stage: 'Evaluate',
      action: '构建测试集，复盘运行结果与 Bad Case，验证是否达成业务目标',
      deliverable: 'Evaluation Report',
    },
    {
      no: '06',
      stage: 'Iterate',
      action: '不追求首版完美，将每次实验与反馈沉淀为可复用的系统改进',
      deliverable: 'Continuous Improvement',
    },
  ] as ProcessStep[],
  closing: 'AI accelerates execution. Human judgment defines direction.',
};

// ---------- 17:00 暮 ----------

export const DUSK = {
  quote: "I don't just want to understand what's possible. I want to find out what is actually useful.",
  zh: '我不想只搞清楚"什么能做到"，我想知道"什么真的有用"。',
};

// ---------- 20:00 读 ----------

export const READING = {
  eyebrow: '一天里最安静的钟点',
  headline: 'Curiosity, measured in hours.',
  lead: '读得慢，也读得杂。八年里最安静的时刻几乎都给了书。',
};

// ---------- 22:00 问 ----------

interface Experiment {
  no: string;
  title: string;
  tag: string;
  body: string;
}

export const QUESTIONS = {
  eyebrow: '不是所有问题都要马上有答案',
  headline: 'Not everything needs an answer right away.',
  lead: '用小步实验验证技术边界与适用条件；允许证伪，也允许暂存未解之问。',
  experiments: [
    {
      no: '01',
      title: 'RAG vs. Long Context',
      tag: 'AI Experiments',
      body: '按信息体量与任务类型对比检索增强与长上下文在准确率、延迟与 Token 成本上的实际边界。',
    },
    {
      no: '02',
      title: 'Single Agent vs. Multi-Agent',
      tag: 'Agent Architecture',
      body: '评估不同任务复杂度下，多智能体协作带来的能力增益与调度开销、稳定性损耗之间的权衡。',
    },
    {
      no: '03',
      title: 'Long-Term Agent Memory',
      tag: 'Knowledge Systems',
      body: '研究长期记忆的信息提炼、动态更新、关联检索与防冗余机制，提升长周期上下文可靠性。',
    },
    {
      no: '04',
      title: 'AI Coding Workflow',
      tag: 'Engineering Lab',
      body: '探索需求拆解、Spec 驱动开发、多任务编排、代码审查与自动化测试闭环的最佳实践。',
    },
    {
      no: '05',
      title: 'MCP & Permission Isolation',
      tag: 'Agent Security',
      body: '在工具调用能力扩展的背景下，设计权限隔离、高危操作审批流与本地沙箱运行安全机制。',
    },
    {
      no: '06',
      title: 'The Next Human-AI Interface',
      tag: 'Interaction Design',
      body: '探索主动式任务协作、语音及多模态交互，以及超越传统聊天框的 AI 原生工作界面。',
    },
  ] as Experiment[],
  notesLabel: 'Thinking out loud',
  notes: [
    {
      no: '01',
      tag: 'AI & Future',
      q: 'AI 不只是提高效率，它正在改变我们解决问题的方式',
      body: '从工具辅助到任务协作，人机分工与工作组织方式如何重排。',
    },
    {
      no: '02',
      tag: 'Engineering',
      q: '为什么一个能够运行的 AI Demo，不等于一个可靠的产品？',
      body: '拆解异常输入、数据质量、系统稳定性与推理成本等生产级挑战。',
    },
    {
      no: '03',
      tag: 'Product & Business',
      q: '为什么企业部署了 AI，却不一定提高了生产力？',
      body: '工具引入不等于流程重塑，唯有切中真实业务瓶颈才能转化为有效产出。',
    },
    {
      no: '04',
      tag: 'Learning in Public',
      q: '从 Prompt 到 Spec：重新理解 AI Coding',
      body: '当 AI 深度参与软件开发，需求定义、上下文工程与质量验证成为核心壁垒。',
    },
  ],
  closing: 'Some experiments lead to answers. Others lead to better questions.',
};

// ---------- 23:00 联 ----------

export const CONTACT = {
  eyebrow: '一个还在探索的人',
  headline: 'Still exploring. Always building.',
  bio: '我习惯通过真实构建与跨领域方法组合去理解技术，而不是停留在收集概念与工具名词。在持续实验的过程中，有些想法会演进为完整系统，有些则会在验证中被证伪。我希望始终保留这种开放、务实的探索状态——不急于把每次尝试包装成定论，也不停止对新问题的好奇。',
  motto: ['Stay curious.', 'Think independently.', 'Build continuously.'],
  belief: 'I believe the most valuable skill is not knowing every answer, but knowing how to find, test and build one.',
  beliefZh: '真正重要的能力不是知道所有答案，而是能够找到问题、验证判断，并把想法变成现实。',
  ctaHeadline: 'Have a problem worth solving?',
  ctaLead: '如果有值得探索的问题，不妨一起试试。持续关注 AI 应用、智能体系统、工程落地与产品创新。',
  email: '670243280@qq.com',
  phone: '19092408896',
  github: 'https://github.com/JonHaoo/OrinPortfolio',
  githubLabel: 'github.com/JonHaoo/OrinPortfolio',
  location: '广州',
};

// ---------- 24:00 尾声 ----------

export const CODA = {
  tagline: 'Curious about the world. Still figuring things out.',
  copyright: 'Built with curiosity and a little help from AI.',
};

export const NAV = [
  { label: '想', href: '#thinking' },
  { label: '造', href: '#making' },
  { label: '法', href: '#method' },
  { label: '读', href: '#reading' },
  { label: '问', href: '#questions' },
  { label: '联', href: '#contact' },
];

/**
 * 沉淀下来的文档。
 * 旧版它们和章节锚点混在页脚同一行 14px 文字里，几乎看不见。
 * 这里给每个文档一句说明——入口要让人知道点进去是什么，才值得被点。
 */
export interface DocLink {
  no: string;
  label: string;
  href: string;
  desc: string;
}

export const DOCS: DocLink[] = [
  {
    no: '01',
    label: '阅读账本',
    href: 'reading/',
    // 数字从数据源读，不手写：数据更新后这句自动同步
    desc: `八年、${WEREAD.totals.hours} 小时、${WEREAD.totals.notes} 条笔记的完整凭证`,
  },
  {
    no: '02',
    label: '研发 SOP',
    href: 'workflow/',
    desc: '把「AI 写代码」变成一条可验证的研发流程',
  },
  {
    no: '03',
    label: '设计 SOP',
    href: 'design-sop/',
    desc: '视觉、体验、动效三维独立决策，每个结论都要有证据',
  },
  {
    no: '04',
    label: '短剧 SOP',
    href: 'drama-sop/',
    desc: 'AI 短剧与漫剧的执行级工序、门槛与清单',
  },
  {
    no: '05',
    label: '提示词库',
    href: 'prompts/',
    desc: '日常高频复用的 Prompt，按六类整理，一键复制',
  },
];
