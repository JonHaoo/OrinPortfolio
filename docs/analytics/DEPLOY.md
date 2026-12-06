# 访问监控模块 · 部署指南

个人作品集的轻量访问监控，三条组件构成：

| 组件 | 位置 | 作用 |
| --- | --- | --- |
| 埋点脚本 | `src/scripts/analytics.ts`（经 `Layout.astro` 全站注入） | 采集 PV / 停留时长 / 点击 / 滚动深度，批量上报 |
| 接收与查询 | `cloud-functions/api/collect.js`、`cloud-functions/api/stats.js` | Makers Cloud Functions；写入/读取 Blob，服务端注入 IP 与归属地 |
| 监控看板 | `public/dashboard.html` | 随站点部署，在线地址 `/dashboard.html`；也可本地打开 |

数据落在腾讯云 EdgeOne Blob（免费 1GB，一事件一文件，key 为 `events/YYYYMMDD/<时间戳>-<序号>-<随机>.json`）。**不依赖任何第三方统计服务**，数据完全在自己账号里。原 KV 方案因存储服务开通一直在审批中，已迁移到无需审批的 Blob。

---

## 一、部署到 EdgeOne Makers（免费，国内访问稳定）

站点目前只有 GitHub Pages（大陆访问不稳）。把同一个仓库接入 EdgeOne Makers 后：站点托管、云函数、Blob 三件事都解决，埋点与站点同源（`/api/collect`），无跨域问题。**GitHub Pages 原样保留**，两条发布渠道互不影响。

### 1. 创建项目（约 3 分钟）

1. 登录腾讯云 → 进入控制台 **[EdgeOne Pages](https://console.cloud.tencent.com/edgeone/pages)**（即 EdgeOne Makers）；免费版无需付费，开通即可
2. **创建项目 → 从 Git 导入**：授权 GitHub 后选择 `JonHaoo/OrinPortfolio` 仓库，分支 `main`
3. 构建配置：
   - 框架：`Astro`（或手动填写）
   - **构建命令**：`npm run build`
   - **输出目录**：`dist`
   - 环境变量：**不要**设置 `ASTRO_BASE`（保持 base 为 `/`，与 GitHub Pages 工作流的子路径模式不同，这是故意的）
4. 保存后自动构建，成功后获得默认域名，形如 `https://xxx.edgeone.app`（自带免费 SSL，大陆访问走腾讯边缘节点，这就是访客要访问的稳定地址）

### 2. Blob 存储（无需开通/审批）

Blob 由 SDK 首次调用时自动创建命名空间，控制台无需配置：

1. 依赖已加入 `package.json`：`@edgeone/pages-blob@^0.0.21`
2. 两个 Cloud Function 均使用 `getStore({ name: "analytics", consistency: "strong" })`；**必须带 `consistency: "strong"`**，否则会读到刚写入前的旧数据
3. 当前状态：`collect.js` 写入与 `stats.js` 查询均已实现；查询按天列 key、限并发读取、超上限保留最新数据

### 3. 配置查询 Token

看板拿数据走 `/api/stats`，需要 token 鉴权：

1. 本地生成一串随机 token（示例）：

   ```bash
   openssl rand -hex 16
   ```

2. 项目详情 → **环境变量** → 新增：
   - 键：`ANALYTICS_TOKEN`
   - 值：上面生成的随机串（生产/预览环境都加）

`stats.js` 优先读环境变量；未配置时会明确报错提示，不会裸奔。

### 4. 发布与验证

1. 把本仓库最新代码 push 到 `main`（EdgeOne 随 Git 自动构建；`cloud-functions/` 目录会被平台按路由规则 `/api/collect`、`/api/stats` 一并部署）
2. 打开 `https://xxx.edgeone.app/`，正常浏览几分钟（点几处、滚动、切页）
3. 验证链路（任选）：
   - 浏览器 DevTools → Network：应看到 `POST /api/collect` 返回 `{"ok":true}`
   - 或访问 `https://xxx.edgeone.app/api/stats?token=<你的token>&days=1`，应返回 JSON 事件列表
4. 打开 `https://xxx.edgeone.app/dashboard.html`（看板已随站点部署；本地开发时为 `http://localhost:4321/dashboard.html`）：
   - API Base 会自动预填为当前站点域名；**不要填带 `?eo_token=` 的预览链接**，预览参数只用于打开站点首页以保持登录态
   - 只需填写 `ANALYTICS_TOKEN`，保存后即可看到数据；配置存本机 localStorage
   - 「导出」按钮可把原始事件备份为 JSON

## 二、监控口径（看板怎么算的）

- **PV**：页面加载/软导航进入（`ty=pv`）
- **UV**：独立访客 `vid`（localStorage 持久），清缓存或换设备会重复计数
- **会话**：`sid`，30 分钟无事件切新会话（与主流统计工具口径一致）
- **停留时长**：只累计前台可见时间（切后台暂停）；页面离开/切换前经 `sendBeacon` 上报，极端断网可能丢失最后一次上报
- **点击**：a/button 等交互元素；元素加 `data-track="名称"` 可自定义显示名（优先级最高）；同页 800ms 节流
- **IP / 归属地 / 运营商**：由云函数从 `context.clientIp` / `context.geo` 注入（EdgeOne 出口信息），浏览器端不采集
- **疑似爬虫**：UA 命中常见爬虫特征时在访客列表标记
- **dnt**：用户开启「禁止跟踪」时不采集

## 三、附录

### A. 站点继续用 GitHub Pages 时的跨域上报

埋点默认同源 `/api/collect`。若想让 `jonhaoo.github.io` 上的版本也上报到 EdgeOne，改两个函数任一处把端点指过去：

- 在 `.github/workflows/deploy.yml` 的 build 步骤加环境变量，构建时注入：

  ```yaml
      - name: Build
        run: npm run build
        env:
          ASTRO_BASE: /OrinPortfolio
          PUBLIC_ANALYTICS_ENDPOINT: https://xxx.edgeone.app/api/collect
  ```

- 或在 `src/layouts/Layout.astro` 的 `<head>` 里加一行全局覆盖：

  ```html
  <script is:inline>window.__ANALYTICS_ENDPOINT__ = 'https://xxx.edgeone.app/api/collect';</script>
  ```

（两个云函数均返回 `Access-Control-Allow-Origin: *`，跨域 POST 可直连。）

### B. 数据管理

- **存储位置**：控制台 → 存储 → Blob 存储 → `analytics` 命名空间 → `events/YYYYMMDD/` 前缀
- **容量估算**：单事件约 300–400 字节；日均 100 PV、每 PV 约 8 事件 → 每年约 100MB，远低于免费 1GB
- **备份**：看板「导出」按钮（按当前时间范围导出 JSON）
- **清理**：`tools/cleanup-analytics.mjs`（默认 dry-run，需 `EDGEONE_PAGES_API_TOKEN`；默认保留 90 天，可用 `ANALYTICS_RETENTION_DAYS` 覆盖）
- **本地开发**：`localhost/127.0.0.1` 自动不上报，不产生脏数据

### C. 已知限制（诚实口径）

1. 查询上限 `MAX_KEYS=5000` / `MAX_EVENTS=20000`，触发时保留最新数据并在 `truncated` 字段计数；个人站量级下基本不会触发
2. IP 记录取自 EdgeOne 的 `eo-connecting-ip`（即与边缘节点建立连接的 IP）。若访客经过代理/VPN 或开发者本机经过 WorkBuddy 沙箱代理，记录的是代理出口 IP，可能与用户自己查到的公网 IP 不同；不使用 `X-Forwarded-For`，因为客户端可伪造
3. EdgeOne 地理库按该连接 IP 解析归属地，与商业 IP 库可能有个别城市级偏差，省级精度可靠
4. 隐私合规：IP 属个人信息，已在页脚加了「本站使用匿名访问统计」告知；数据仅供站长自用，请勿公开分享看板链接或 token
