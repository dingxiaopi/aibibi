/**
 * Same-tier comparison: every registered plan is placed in one tier (entry,
 * main, top) in config/plan-tiers.json, kept apart from the app registry so
 * adding an app and placing its plans are separate edits. Monthly and yearly
 * plans are never mixed: a tier is always compared one billing period at a time.
 *
 * Prices come only from the snapshot's plan boards, so the usual rules apply:
 * unavailable, missing, ambiguous, failed and stale prices are listed with their
 * reason and never ranked. Nothing is estimated.
 */
import config from "../../config/plan-tiers.json";
import {
  planBoard,
  regionRef,
  storeUrl,
  STALE_DAYS,
  type AppRef,
  type ExcludedReason,
  type PlanBoard,
  type RankedPrice,
  type RegionRef,
  type Snapshot,
  type SnapshotMeta,
} from "./app-prices";

export type Tier = { id: string; name: string; summary: string };
export type Period = "month" | "year";
export type TierEntry = { app: string; plan: string; tier: string };

const ID = /^[a-z0-9-]{1,40}$/;

/** Shape checks for config/plan-tiers.json; throws on the first problem. */
export function parseTiers(value: unknown): { tiers: Tier[]; defaultTier: string; plans: TierEntry[] } {
  const fail = (message: string): never => {
    throw new Error(`config/plan-tiers.json: ${message}`);
  };
  const root = value as { tiers?: unknown; plans?: unknown };
  if (!root || !Array.isArray(root.tiers) || !root.tiers.length) fail("tiers must be a non-empty list");
  if (!Array.isArray(root.plans)) fail("plans must be a list");
  const tiers: Tier[] = [];
  let defaultTier = "";
  for (const raw of root.tiers as Record<string, unknown>[]) {
    const { id, name, summary } = raw ?? {};
    if (typeof id !== "string" || !ID.test(id)) fail(`invalid tier id ${String(id)}`);
    if (typeof name !== "string" || !name || typeof summary !== "string" || !summary)
      fail(`tier ${id} needs a name and a summary`);
    if (tiers.some((t) => t.id === id)) fail(`duplicate tier ${id}`);
    if (raw.default === true) {
      if (defaultTier) fail("only one tier can be the default");
      defaultTier = id as string;
    }
    tiers.push({ id: id as string, name: name as string, summary: summary as string });
  }
  const seen = new Set<string>();
  const plans: TierEntry[] = [];
  for (const raw of root.plans as Record<string, unknown>[]) {
    const { app, plan, tier } = raw ?? {};
    if (typeof app !== "string" || typeof plan !== "string" || !ID.test(app) || !ID.test(plan))
      fail(`invalid plan entry ${JSON.stringify(raw)}`);
    if (!tiers.some((t) => t.id === tier)) fail(`${app}/${plan} has an unknown tier ${String(tier)}`);
    const key = `${app}/${plan}`;
    if (seen.has(key)) fail(`${key} is placed more than once`);
    seen.add(key);
    plans.push({ app: app as string, plan: plan as string, tier: tier as string });
  }
  return { tiers, defaultTier: defaultTier || tiers[0].id, plans };
}

const parsed = parseTiers(config);
export const TIERS: Tier[] = parsed.tiers;
export const DEFAULT_TIER = parsed.defaultTier;
export const TIER_PLANS: TierEntry[] = parsed.plans;
export const findTier = (id: string) => TIERS.find((t) => t.id === id) ?? null;
/** The tier of one app's plan; null when the plan is not placed. */
export const tierOf = (app: string, plan: string) =>
  TIER_PLANS.find((p) => p.app === app && p.plan === plan)?.tier ?? null;

export type TierApp = {
  app: AppRef;
  /** This app's plans in the tier, both periods, in config order. */
  plans: PlanBoard[];
};
export type TierResponse = SnapshotMeta & {
  tier: Tier;
  tiers: Tier[];
  regions: RegionRef[];
  /** Every app of the snapshot, even without a plan in this tier, in snapshot order. */
  apps: TierApp[];
};

/** Plan boards of one tier, grouped by app. Placed plans missing from the snapshot are skipped. */
export function tierResponse(data: Snapshot, id: string, now: number): TierResponse | null {
  const tier = findTier(id);
  if (!tier) return null;
  return {
    collected_at: data.collected_at,
    source: data.source,
    fx: { source: data.fx.source, updated_at: data.fx.updated_at },
    stale_days: STALE_DAYS,
    tier,
    tiers: TIERS,
    regions: data.regions.map(regionRef),
    apps: data.apps.map((app) => ({
      app: {
        id: app.id,
        name: app.name,
        provider: app.provider,
        app_store_id: app.app_store_id,
        store_url: storeUrl(app),
      },
      plans: TIER_PLANS.filter((p) => p.tier === tier.id && p.app === app.id)
        .map((p) => data.plans.find((plan) => plan.app === app.id && plan.id === p.plan))
        .filter((plan) => plan !== undefined)
        .map((plan) => planBoard(data, app, plan, now)),
    })),
  };
}

export type TierCell = {
  plan: PlanBoard["plan"];
  /** Comparable price in the chosen region; null with a reason otherwise. */
  price: RankedPrice | null;
  reason: ExcludedReason | null;
  /** Cheapest comparable region of this plan anywhere. */
  lowest: RankedPrice | null;
  /** Comparable regions of this plan; `price.rank` is out of this many. */
  total: number;
};
export type TierRow = {
  app: AppRef;
  cells: TierCell[];
  /** Cheapest comparable price of this app in the region, or null. */
  best: RankedPrice | null;
};

/**
 * One region, one period: each app's plans of the tier side by side. Apps with a
 * comparable price come first, cheapest first; then apps whose plans have no
 * comparable price here; then apps without a plan in this tier and period.
 */
export function tierRegion(res: TierResponse, period: Period, code: string): TierRow[] {
  const rows = res.apps.map(({ app, plans }) => {
    const cells: TierCell[] = plans
      .filter((b) => b.plan.period === period)
      .map((b) => {
        const price = b.prices.find((p) => p.code === code) ?? null;
        return {
          plan: b.plan,
          price,
          reason: price ? null : (b.excluded.find((e) => e.code === code)?.reason ?? "unchecked"),
          lowest: b.lowest,
          total: b.prices.length,
        };
      });
    const priced = cells.flatMap((c) => (c.price ? [c.price] : []));
    const best = priced.length ? priced.reduce((a, b) => (b.cny < a.cny ? b : a)) : null;
    return { app, cells, best };
  });
  const order = (row: TierRow) => (row.best ? 0 : row.cells.length ? 1 : 2);
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        order(a.row) - order(b.row) ||
        (a.row.best && b.row.best ? a.row.best.cny - b.row.best.cny : 0) ||
        a.index - b.index,
    )
    .map(({ row }) => row);
}

/** Whether any app has a plan of this tier billed in this period. */
export const hasPeriod = (res: TierResponse, period: Period) =>
  res.apps.some((a) => a.plans.some((b) => b.plan.period === period));
