# OrinPortfolio

个人作品集网站（AI 解决方案工程师 / FDE 方向），首页采用编辑式视觉与响应式布局。

## 技术栈

- [Astro](https://astro.build/) — 静态站点框架
- 原生 CSS（自定义属性实现明暗双主题）+ 原生 TS
- [three.js](https://threejs.org/) — Hero Q 版 3D 形象（点「3D」按钮才动态加载脚本与模型，默认静态海报；WebGL 不可用时自动回退）
- [GSAP](https://gsap.com/) + ScrollTrigger、[Lenis](https://lenis.darkroom.engineering/) — `/reading/` 阅读档案页专属（滚动叙事 + 平滑滚动；触摸与 prefers-reduced-motion 走原生路径）
- 字体：展示字 ZCOOL QingKe HuangYou / Archivo Black 与数据字 Space Grotesk 自托管（@fontsource）；中文正文走系统字体栈（PingFang / 微软雅黑 / Noto CJK），避免自托管中文字体的十几 MB 子集成本

## 功能

- 首页：Hero / 关于我 / 作品 / 方法论 / 阅读账本 / 联系方式
- 独立页面：`/reading/` 阅读档案（编辑式数据叙事：四叙事阶段 / 逐日热力图 / 双口径分类对比 / 交互式图表）、`/workflow/` 研发工作流规范、`/design-sop/` 设计 SOP、`/drama-sop/` 短剧制作 SOP、`/prompts/` 提示词库（个人常用 Prompt 六类整理，一键复制 + 分类筛选）
- 阅读数据管线：`src/data/weread.json` 是站点唯一数据源；它由仓库同级的 `weread-data/export_site_data.py` 从微信读书 Agent API 原始快照加工而来（更新数据只需重跑脚本）
- 明暗主题切换（右上角开关，localStorage 持久化）
- 访问统计（自有轻量埋点：PV / 停留 / 点击 / 滚动 → EdgeOne Makers 云函数 + Blob，见 `docs/analytics/`）
- 首页 3D 形象按需加载；阅读档案页使用独立滚动叙事动效

## 目录结构

```
├── public/            # 静态资源（作品图、书籍封面、Hero 形象与 3D 模型）+ 在线看板 dashboard.html
├── docs/analytics/    # 访问监控部署指南
├── cloud-functions/api/ # Makers Cloud Functions（collect.js 写入 Blob / stats.js 鉴权查询）
├── src/
│   ├── components/
│   │   ├── reading/   # 阅读档案页组件
│   │   └── v2/        # 当前首页区块与全站页眉/页脚
│   ├── data/          # 站点数据源（weread.json 快照、阅读视图层、提示词与作品数据）
│   ├── layouts/       # 首页 v2 与子页面布局
│   ├── pages/         # 页面入口
│   ├── scripts/       # 浏览器端 TS（3D 形象 / 首页运镜 / 阅读动效 / 埋点）
│   └── styles/        # 页面样式（v2 首页与现有子页面）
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
