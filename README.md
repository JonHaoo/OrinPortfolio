# OrinPortfolio

个人作品集网站。首页《一天》：滚动就是时间——从 00:00 走到 23:00，
一块固定的 WebGL 舞台随时间改变天色与粒子形态。

## 技术栈

- [Astro](https://astro.build/) — 静态站点框架
- 原生 CSS（`--d-` 自定义属性）+ 原生 TS，首页不用任何动画库
- **原生 WebGL**（无 three.js）— 首页舞台：3200 点粒子在 8 个形态间变形，天空按小时插值
- 字体：拉丁大标题走系统衬线（Iowan / Palatino / Georgia），中文大标题走宋体，数据字 Space Grotesk 自托管；中文正文走系统字体栈

## 功能

### 首页《一天》

滚动位置 = 一天中的时刻。右侧 24 小时刻度尺的刻度长度来自真实阅读时长分布
（`hours24`），指针随滚动移动，八个章节标记可点击跳转。

| 时刻 | 章节 | 粒子形态 |
| :--- | :--- | :--- |
| 00:00 | 序 | 缺一块的球 —— 已知与未知的边界 |
| 03:00 | 想 | 四条倾角不同的轨道 —— 四个关注方向 |
| 06:00 | 造 | 三层格点 —— 模型 / 数据 / 工具与流程 |
| 13:00 | 法 | 环面 —— 迭代闭环 |
| 17:00 | 暮 | 收拢成一团 |
| 20:00 | 读 | 年环：365 点，半径 = 当天阅读分钟数 |
| 22:00 | 问 | 六个星团 —— 六个没有答案的问题 |
| 23:00 | 联 | 一盏灯 |

天色分三段：夜（< 6:00）、昼（6:00–18:30）、暮（> 18:30）。
固定 UI 走 `mix-blend-mode: difference`，随底色自动反色；没有明暗主题开关。
指针是一盏灯：靠近的粒子被照暖并推开。

降级：WebGL 不可用 → CSS 渐变兜底；无 JS → 完整静态排版；
`prefers-reduced-motion` → 不初始化舞台与动画，内容全部可读。

### 阅读账本 `/reading/`

首页 20:00「读」章节的展开版：首页给四个数字，这里给全部凭证。

| 章 | 内容 |
| :--- | :--- |
| 01 总账 | 四个总账读数 + 2026 进行中 |
| 02 轨迹 | 年度 / 逐月 / 逐日热力图 / 24 小时 |
| 03 心智 | 分类双口径 / 作者 / 出版社 / 读得最多 |
| 04 书架 | 三层观察（事实·推断·自述）/ 最近读完 / 读书之最 / 勋章 |
| 尾声 | 口径说明 + 返回 |

口径纪律（沿用旧页，一条不改）：2026 进行中用斜纹与虚线标出，不可与完整年度比较；
分类只做「八年总体」与「2026」两个口径对比，不虚构逐年趋势；听书专辑单独列出。
右侧章节尺指针随滚动移动，可点击跳转；分类与排行用原生 `<details>`，无 JS 也可展开。

### 其它

- 文档页：`/workflow/` 研发工作流规范、`/design-sop/` 设计 SOP、`/drama-sop/` 短剧制作 SOP、`/prompts/` 提示词库（个人常用 Prompt 六类整理，一键复制 + 分类筛选）
- 阅读数据管线：`src/data/weread.json` 是站点唯一数据源；它由仓库同级的 `weread-data/export_site_data.py` 从微信读书 Agent API 原始快照加工而来（更新数据只需重跑脚本）
- 访问统计（自有轻量埋点：PV / 停留 / 点击 / 滚动 → EdgeOne Makers 云函数 + Blob，见 `docs/analytics/`）

## 目录结构

```
├── public/            # 静态资源（作品图、书籍封面、Hero 形象与 3D 模型）+ 在线看板 dashboard.html
├── docs/analytics/    # 访问监控部署指南
├── cloud-functions/api/ # Makers Cloud Functions（collect.js 写入 Blob / stats.js 鉴权查询）
├── src/
│   ├── components/
│   │   ├── day/       # 首页《一天》八个章节 + 固定界面（时刻尺 / 导航）
│   │   └── ledger/    # 阅读账本四章 + 尾声 + 固定界面（章节尺 / 导航）
│   ├── data/          # 站点数据源（day.ts 首页文案、ledger.ts 账本文案与派生、weread.json 快照、提示词与作品数据）
│   ├── layouts/       # LayoutDay（首页）/ LayoutLedger（账本）/ Layout（文档页）
│   ├── pages/         # 页面入口
│   ├── scripts/       # 浏览器端 TS（day-stage 舞台 / day-motion / ledger-motion / 埋点）
│   └── styles/        # day/（首页设计系统）、ledger/（账本）、其余为文档页样式
├── tools/             # 图片资源处理脚本
└── astro.config.mjs
```

## 快速开始

```bash
npm install
npm run dev      # 本地开发，默认 http://localhost:4321
npm run build    # 构建到 dist/
npm run preview  # 本地预览构建产物
```

## 部署

- **EdgeOne Makers（主要渠道，大陆访问稳定）**：同一仓库 Git 导入，构建命令 `npm run build`、输出 `dist`、base 保持 `/`；`cloud-functions/` 提供 `/api/collect`、`/api/stats` 两个云函数，配套 Blob 存储即为访问监控后端。部署步骤见 [docs/analytics/DEPLOY.md](docs/analytics/DEPLOY.md)，监控看板在线地址为站点根路径下的 `/dashboard.html`。
- **GitHub Pages**：push 到 `main` 自动构建发布（`.github/workflows/deploy.yml`），地址 https://jonhaoo.github.io/OrinPortfolio/ 。子路径 base 由工作流注入 `ASTRO_BASE=/OrinPortfolio`。
- **WorkBuddy 应用托管**：构建 `npm run build` 后发布 `dist/` 目录（默认 base 为根路径 `/`）。

## 文档索引

- `docs/analytics/DEPLOY.md` — 访问监控：EdgeOne 部署 / Blob 存储 / 看板使用

## 说明

- 页面内容基于真实经历整理，项目与数据均为可核实信息；文案在 `src/components/` 与 `src/pages/` 中调整。
- 阅读数据为快照：原始 JSON 由微信读书 Agent API 抓取（仓库同级 `weread-data/`），`export_site_data.py` 加工为 `src/data/weread.json`，`src/data/reading.ts` 只做视图层派生——更新时重跑脚本，首页与档案页自动同步。

> AI生成
