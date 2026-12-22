/** Which pages a recorded App Store price change affects, for the sitemap and IndexNow. */
import { snapshotRows, type HistoryRow } from "../../shared/price-history";
import type { Snapshot } from "../../shared/app-prices";
import { tierOf } from "../../shared/plan-tiers";
import { MAP_PATH, mapPath } from "../../shared/price-map";

type Place = Pick<HistoryRow, "app" | "plan" | "region">;

/** Page paths (without a language prefix) that show this price. */
export function pricePages({ app, plan, region }: Place): string[] {
  const tier = tierOf(app, plan);
  return [
    "/",
    "/regions",
    "/changes",
    "/planner",
    MAP_PATH,
    mapPath(app),
    `/apps/${app}`,
    `/apps/${app}/${plan}`,
    `/regions/${region}`,
    ...(tier ? [`/tiers/${tier}`] : []),
  ];
}

/**
 * When a price on each page last changed (or was first recorded). Collecting an
 * unchanged price again does not count, so the time stays meaningful to search
 * engines. Without recorded history the observation times are used; a page
 * without any price is left out.
 */
export function lastChanged(data: Snapshot, history: HistoryRow[]): Map<string, number> {
  const plans = new Set(data.plans.map((p) => `${p.app}/${p.id}`));
  const times = new Map<string, number>();
  for (const row of history.length ? history : snapshotRows(data)) {
    const at = Date.parse(row.observed_at);
    if (!Number.isFinite(at) || !plans.has(`${row.app}/${row.plan}`)) continue;
    for (const path of pricePages(row)) times.set(path, Math.max(at, times.get(path) ?? 0));
  }
  return times;
}
