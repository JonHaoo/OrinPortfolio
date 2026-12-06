// ============================================================
// 清理 Blob 中的过期访问事件（本地脚本，不在 Cloud Function 内运行）
//
// 用法:
//   EDGEONE_PAGES_API_TOKEN=<你的 API Token> node tools/cleanup-analytics.mjs
//   默认 dry-run，只打印将删除的 key；确认后加 --apply 才真正删除。
//   可用 ANALYTICS_RETENTION_DAYS 覆盖默认保留天数（90）。
// ============================================================
import { getStore } from "@edgeone/pages-blob";

const PROJECT_ID = process.env.EDGEONE_PROJECT_ID || "makers-2y8pbvprkshj";
const TOKEN = process.env.EDGEONE_PAGES_API_TOKEN;
const APPLY = process.argv.includes("--apply");
const RETENTION_DAYS = Number(process.env.ANALYTICS_RETENTION_DAYS || 90);
const DELETE_CONCURRENCY = 20;

if (!TOKEN) {
  console.error("缺少 EDGEONE_PAGES_API_TOKEN，请在 EdgeOne 控制台创建 API Token 后重试。");
  process.exit(1);
}
if (!Number.isInteger(RETENTION_DAYS) || RETENTION_DAYS < 1) {
  console.error("ANALYTICS_RETENTION_DAYS 必须是正整数。");
  process.exit(1);
}

function bjToday() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

function addDays(dayStr, delta) {
  const y = Number(dayStr.slice(0, 4));
  const m = Number(dayStr.slice(4, 6)) - 1;
  const d = Number(dayStr.slice(6, 8));
  const t = new Date(Date.UTC(y, m, d) + delta * 86400000);
  return `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, "0")}${String(t.getUTCDate()).padStart(2, "0")}`;
}

const store = getStore({
  name: "analytics",
  projectId: PROJECT_ID,
  token: TOKEN,
  consistency: "strong",
});

const today = bjToday();
const cutoff = addDays(today, -(RETENTION_DAYS - 1));

console.log(`项目: ${PROJECT_ID} | 今天(北京): ${today} | 保留起日: ${cutoff} | 模式: ${APPLY ? "APPLY" : "DRY-RUN"}`);

const { blobs } = await store.list({ prefix: "events/", consistency: "strong" });
const allKeys = (blobs || []).map((b) => b.key).filter(Boolean);

const expired = allKeys.filter((key) => {
  const m = key.match(/^events\/(\d{8})\//);
  return m && m[1] < cutoff;
});

console.log(`扫描 ${allKeys.length} 个 key，其中过期 ${expired.length} 个。`);
if (!expired.length) process.exit(0);

console.log("样例（前 5 个）:");
for (const key of expired.slice(0, 5)) console.log(`  ${key}`);

if (!APPLY) {
  console.log("DRY-RUN 结束，未删除任何文件。确认无误后加 --apply 执行。");
  process.exit(0);
}

let cursor = 0;
let deleted = 0;
let failed = 0;
await Promise.all(
  Array.from({ length: Math.min(DELETE_CONCURRENCY, expired.length) }, async () => {
    while (cursor < expired.length) {
      const key = expired[cursor++];
      try {
        await store.delete(key);
        deleted++;
      } catch {
        failed++;
      }
      if ((deleted + failed) % 100 === 0) {
        console.log(`进度 ${deleted + failed}/${expired.length}`);
      }
    }
  })
);

console.log(`完成：删除 ${deleted} 个，失败 ${failed} 个。`);
if (failed) process.exitCode = 1;
