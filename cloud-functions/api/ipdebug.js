// 临时诊断函数：查看 EdgeOne 传给云函数的 IP 相关请求头
export async function onRequest({ request, clientIp, geo }) {
  const headers = {};
  for (const [k, v] of request.headers.entries()) {
    if (/^(eo-|x-|cf-|forwarded|true-client)/i.test(k)) headers[k] = v;
  }
  return new Response(
    JSON.stringify({ clientIp, geo, eo: request.eo || null, headers }, null, 2),
    { headers: { "Content-Type": "application/json; charset=UTF-8" } }
  );
}
