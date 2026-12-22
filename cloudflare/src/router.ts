import { json, collectorAuthorized } from "./auth";
import { appStoreRoutes, publicApi } from "./app-store";
import { ingestSnapshot } from "./official-data";

export async function routeApi(request: Request, env: Env, ctx: ExecutionContext, url = new URL(request.url)) {
  if (url.pathname === "/api/collector/official") {
    if (!(await collectorAuthorized(request, env))) return json({ error: "采集令牌无效" }, 401);
    if (request.method !== "PUT") return json({ error: "方法不支持" }, 405);
    return ingestSnapshot(request, env, ctx);
  }
  if (publicApi(url.pathname)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "方法不支持" }, 405);
    // Public and read-only: any site may read it from the browser (no cookies are involved).
    const response = await appStoreRoutes(request, env, url);
    response.headers.set("Access-Control-Allow-Origin", "*");
    return response;
  }
  return json({ error: "接口不存在" }, 404);
}
