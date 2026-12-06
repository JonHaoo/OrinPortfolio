// ============================================================
// /api/stats — 埋点数据查询（Makers Cloud Function + Blob，仅站长使用）
// 迁移自 edge-functions/api/stats.js；KV 天级桶改为 Blob 事件文件。
// 检索策略：按天列 key → 字典序取最新 → 限并发读取 → 截断到上限 → 按 ts 升序返回。
// ============================================================
import { getStore } from "@edgeone/pages-blob";

const STORE_NAME = "analytics";
const CODE_TOKEN = "CHANGE_ME_BEFORE_DEPLOY";
const MAX_DAYS = 90;

// 单次查询上限：个人站量级（30 天约 200 请求）下非常宽裕，可按实测调整。
const MAX_KEYS = 5000;
const MAX_EVENTS = 20000;
const READ_CONCURRENCY = 20; // 并发读取数，避免一次打满函数实例

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", ...CORS_HEADERS },
  });
}

/** 北京时间（UTC+8）的 yyyyMMdd */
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

function validDay(s) {
  return typeof s === "string" && /^\d{8}$/.test(s) && s >= "20240101" && s <= bjToday();
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);

  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const expect = (env && env.ANALYTICS_TOKEN) || CODE_TOKEN;
  if (expect === CODE_TOKEN) {
    return json(
      { ok: false, error: "token_not_configured", hint: "请配置环境变量 ANALYTICS_TOKEN" },
      500
    );
  }
  if (!token || token !== expect) return json({ ok: false, error: "unauthorized" }, 401);

  let from = url.searchParams.get("from");
  let to = url.searchParams.get("to");
  const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 7, 1), MAX_DAYS);
  if (validDay(from) && validDay(to) && from <= to) {
    if (addDays(from, MAX_DAYS) <= to) to = addDays(from, MAX_DAYS - 1);
  } else {
    from = undefined;
    to = undefined;
  }
  if (!from) {
    to = bjToday();
    from = addDays(to, -(days - 1));
  }

  const store = getStore({ name: STORE_NAME, consistency: "strong" });

  try {
    // 1. 按天列 key。list 默认自动分页，这里按天并行以缩短耗时。
    const prefixes = [];
    for (let d = from; d <= to; d = addDays(d, 1)) prefixes.push(`events/${d}/`);

    const listed = await Promise.all(
      prefixes.map((prefix) =>
        store
          .list({ prefix, consistency: "strong" })
          .then((r) => (r && r.blobs) || [])
          .catch(() => [])
      )
    );

    // 2. key 形如 events/YYYYMMDD/<13位时间戳>-...，字典序即时间序。
    const keys = listed.flat().map((b) => b && b.key).filter(Boolean).sort();

    let truncated = 0;
    if (keys.length > MAX_KEYS) {
      truncated += keys.length - MAX_KEYS;
      keys = keys.slice(-MAX_KEYS); // 保留最新的，丢弃最旧的
    }

    // 3. 限并发读取，单条失败按 null 跳过并计入 failed。
    const results = new Array(keys.length);
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(READ_CONCURRENCY, keys.length) }, async () => {
        while (cursor < keys.length) {
          const i = cursor++;
          try {
            results[i] = await store.get(keys[i], { type: "json", consistency: "strong" });
          } catch {
            results[i] = null;
          }
        }
      })
    );

    const events = [];
    let failed = 0;
    for (const item of results) {
      if (!item) {
        failed++;
        continue;
      }
      if (Array.isArray(item)) events.push(...item);
      else events.push(item);
    }

    // 4. 事件上限：保留最新事件（keys 已按时间升序，故从头截断）。
    if (events.length > MAX_EVENTS) {
      truncated += events.length - MAX_EVENTS;
      events.splice(0, events.length - MAX_EVENTS);
    }

    events.sort((a, b) => (a.ts || 0) - (b.ts || 0));

    return json({
      ok: true,
      from,
      to,
      count: events.length,
      truncated,
      failed,
      events,
    });
  } catch (err) {
    return json({ ok: false, error: (err && err.message) || "blob_read_failed" }, 500);
  }
}
