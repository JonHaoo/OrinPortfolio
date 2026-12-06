// ============================================================
// /api/collect — 访问埋点接收（Makers Cloud Function + Blob）
// 迁移自 edge-functions/api/collect.js；KV 改为 Blob，一事件一文件。
// 说明：Cloud Function 的 IP / 地理信息在 context 顶层（clientIp / geo），
//       不再从 request.eo 读取。
// ============================================================
import { getStore } from "@edgeone/pages-blob";

const STORE_NAME = "analytics";
const MAX_EVENTS_PER_BATCH = 50;
const VALID_TYPES = new Set(["pv", "stay", "click", "scroll", "unload"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

/** 北京时间（UTC+8）日期字符串：20261206 */
function bjDayKey(ts = Date.now()) {
  const d = new Date(ts + 8 * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function clip(v, max) {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", ...CORS_HEADERS, ...extra },
  });
}

/**
 * 一事件一文件的 key 生成（你已选定该方案，这里按方案实现）。
 * 形如 events/20261206/1796540000000-000-a1b2c3.json
 * - 时间戳补齐到 13 位，便于 list 后按 key 排序
 * - 同毫秒用序号 + 随机后缀去重，避免并发覆盖
 */
function eventKey(day, ts, index) {
  const seq = String(index).padStart(3, "0");
  const rnd = Math.random().toString(36).slice(2, 8);
  return `events/${day}/${String(ts).padStart(13, "0")}-${seq}-${rnd}.json`;
}

export async function onRequest({ request, clientIp, geo }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }
  if (!payload || !Array.isArray(payload.events) || payload.events.length === 0) {
    return json({ ok: false, error: "no_events" }, 400);
  }

  // EdgeOne 会把真实访客 IP 放在 EO-Client-IP 头里；
  // context.clientIp 在云函数里可能是边缘节点 IP，不能作为访客 IP 使用。
  const headers = request.headers;
  const eoIp = clip(headers.get("eo-client-ip"), 64);
  const xffIp = clip((headers.get("x-forwarded-for") || "").split(",")[0], 64);
  const ip = eoIp || xffIp || clip(clientIp, 64);
  const ipSrc = eoIp ? "eo-client-ip" : (xffIp ? "x-forwarded-for" : "context.clientIp");

  const eo = request.eo || {};
  const g = (eo.geo && Object.keys(eo.geo).length ? eo.geo : geo) || {};
  const ctxInfo = {
    ip,
    ipSrc,
    g: {
      cc: clip(g.countryCodeAlpha2, 2),
      co: clip(g.countryName, 32),
      rg: clip(g.regionName, 32),
      city: clip(g.cityName, 32),
      asn: typeof g.asn === "number" ? g.asn : undefined,
    },
    ua: clip(headers.get("user-agent"), 300),
  };

  const ts = Date.now();
  const day = bjDayKey(ts);
  const events = [];
  const source = payload.events.slice(0, MAX_EVENTS_PER_BATCH);

  for (let i = 0; i < source.length; i++) {
    const ev = source[i] || {};
    const ty = VALID_TYPES.has(ev.ty) ? ev.ty : "unknown";
    const cleaned = {
      ts: typeof ev.t === "number" ? ev.t : ts,
      recvTs: ts,
      ty,
      p: clip(ev.p, 200) || "/",
      sid: clip(payload.sid, 64) || "unknown",
      vid: clip(payload.vid, 64) || "unknown",
    };
    if (i === 0) {
      cleaned.ref = clip(payload.ref, 300);
      cleaned.lang = clip(payload.lang, 16);
      cleaned.sc = clip(payload.sc, 16);
      cleaned.tz = clip(payload.tz, 48);
    }
    if (ev.d && typeof ev.d === "object") {
      const d = {};
      if (typeof ev.d.ms === "number") d.ms = Math.min(Math.max(0, Math.round(ev.d.ms)), 86400000);
      if (typeof ev.d.pct === "number") d.pct = ev.d.pct;
      if (typeof ev.d.l === "string") d.l = ev.d.l.slice(0, 80);
      if (typeof ev.d.tg === "string") d.tg = ev.d.tg.slice(0, 16);
      if (typeof ev.d.h === "string") d.h = ev.d.h.slice(0, 200);
      if (Object.keys(d).length) cleaned.d = d;
    }
    events.push({ ...cleaned, ...ctxInfo });
  }

  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  try {
    await Promise.all(
      events.map((ev, i) => store.setJSON(eventKey(bjDayKey(ev.recvTs), ev.recvTs, i), ev))
    );
    return json({ ok: true, stored: events.length, day });
  } catch (err) {
    return json({ ok: false, error: (err && err.message) || "blob_write_failed" }, 500);
  }
}
