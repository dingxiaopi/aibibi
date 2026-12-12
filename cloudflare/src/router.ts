import { json, collectorAuthorized } from "./auth";
import { appStoreRoutes, APP_STORE_API } from "./app-store";
import { ingestSnapshot } from "./official-data";

export async function routeApi(request: Request, env: Env, url = new URL(request.url)) {
  if (url.pathname === "/api/collector/official") {
    if (!(await collectorAuthorized(request, env))) return json({ error: "采集令牌无效" }, 401);
    if (request.method !== "PUT") return json({ error: "方法不支持" }, 405);
    return ingestSnapshot(request, env);
  }
  if (APP_STORE_API.test(url.pathname)) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "方法不支持" }, 405);
    return appStoreRoutes(request, env, url);
  }
  return json({ error: "接口不存在" }, 404);
}
