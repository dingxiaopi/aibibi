/** Public App Store price API, computed from the latest pushed (or bundled) snapshot. */
import { appDetail, appsResponse, regionDetail, regionsResponse } from "../shared/app-prices";
import { tierResponse } from "../shared/plan-tiers";
import { HEALTH_API, healthResponse } from "../shared/data-health";
import { json } from "./auth";
import { loadSnapshot, snapshotNow } from "./official-data";
import { CHANGES_API, PRICE_HISTORY_API, readChanges, readHistory } from "./price-history";

export const APP_STORE_API = /^\/api\/(apps|regions)(?:\/([a-z0-9-]{1,40}))?$/;
export const TIERS_API = /^\/api\/tiers\/([a-z0-9-]{1,40})$/;
/** Every public, read-only API path. */
export const publicApi = (path: string) =>
  APP_STORE_API.test(path) || TIERS_API.test(path) || PRICE_HISTORY_API.test(path) || path === CHANGES_API || path === HEALTH_API;

export async function appStoreRoutes(request: Request, env: Env, url: URL) {
  if (url.pathname === CHANGES_API) return json(await readChanges(env, await loadSnapshot(env)));
  if (url.pathname === HEALTH_API) {
    const data = await loadSnapshot(env);
    return json(healthResponse(data, snapshotNow(data)));
  }
  const history = PRICE_HISTORY_API.exec(url.pathname);
  if (history) {
    const response = await readHistory(env, await loadSnapshot(env), history[1], history[2]);
    return response ? json(response) : json({ error: "没有这个套餐" }, 404);
  }
  const tier = TIERS_API.exec(url.pathname);
  if (tier) {
    const data = await loadSnapshot(env);
    const response = tierResponse(data, tier[1], snapshotNow(data));
    return response ? json(response) : json({ error: "没有这个档位" }, 404);
  }
  const match = APP_STORE_API.exec(url.pathname);
  if (!match) return json({ error: "接口不存在" }, 404);
  const [, kind, id] = match;
  const data = await loadSnapshot(env);
  const now = snapshotNow(data);
  if (kind === "apps") {
    if (!id) return json(appsResponse(data, now));
    const detail = appDetail(data, id, now);
    return detail ? json(detail) : json({ error: "没有这个应用" }, 404);
  }
  if (!id) return json(regionsResponse(data, now));
  const detail = regionDetail(data, id, now);
  return detail ? json(detail) : json({ error: "没有这个地区" }, 404);
}
