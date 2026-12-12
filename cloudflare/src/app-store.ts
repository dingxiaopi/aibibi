/** Public App Store price API, computed from the latest pushed (or bundled) snapshot. */
import {
  appDetail,
  appsResponse,
  regionDetail,
  regionsResponse,
  type Snapshot,
} from "../shared/app-prices";
import { official } from "../shared/official-prices";
import { json } from "./auth";
import { loadOfficial } from "./official-data";

export const APP_STORE_API = /^\/api\/(apps|regions)(?:\/([a-z0-9-]{1,40}))?$/;

/** The snapshot in use after the version check; ranking always uses the request time. */
export async function currentSnapshot(env: Env) {
  await loadOfficial(env);
  return official as unknown as Snapshot;
}

export async function appStoreRoutes(request: Request, env: Env, url: URL) {
  const match = APP_STORE_API.exec(url.pathname);
  if (!match) return json({ error: "接口不存在" }, 404);
  const [, kind, id] = match;
  const data = await currentSnapshot(env);
  const now = Date.now();
  if (kind === "apps") {
    if (!id) return json(appsResponse(data, now));
    const detail = appDetail(data, id, now);
    return detail ? json(detail) : json({ error: "没有这个应用" }, 404);
  }
  if (!id) return json(regionsResponse(data, now));
  const detail = regionDetail(data, id, now);
  return detail ? json(detail) : json({ error: "没有这个地区" }, 404);
}
