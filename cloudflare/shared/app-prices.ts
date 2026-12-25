/**
 * App Store price views computed from one collector snapshot.
 *
 * Pure functions: the caller passes the snapshot and the current time, so the
 * Worker, server-rendered pages and tests all rank prices the same way.
 * A price is compared only when it was read successfully, is not marked stale
 * and was observed within STALE_DAYS; every other region is listed with the
 * reason it is not compared. Nothing is estimated.
 */
import { regionTax, type RegionTax } from "./region-tax";

export const STALE_DAYS = 7;
export const AREAS = ["asia", "americas", "europe", "africa", "oceania"] as const;
export type Area = (typeof AREAS)[number];
export const AREA_NAMES: Record<Area, string> = {
  asia: "亚洲",
  americas: "美洲",
  europe: "欧洲",
  africa: "非洲",
  oceania: "大洋洲",
};

export type SnapshotApp = {
  id: string;
  name: string;
  provider: string;
  app_store_id: string;
  slug?: string;
  featured?: string;
};
export type SnapshotPlan = {
  app: string;
  id: string;
  label: string;
  period: "month" | "year";
};
export type SnapshotRegion = {
  code: string;
  name: string;
  currency: string;
  area?: Area;
};
export type SnapshotPrice = {
  app: string;
  plan: string;
  region: string;
  status: "ok" | "missing" | "review";
  source_url: string;
  price?: number;
  currency?: string;
  display_price?: string;
  cny?: number;
  usd?: number;
  observed_at?: string;
  attempted_at?: string;
  stale?: boolean;
  channel?: string;
};
export type SnapshotMark = {
  app: string;
  region: string;
  checked_at?: string;
  attempted_at?: string;
  channel?: string;
  error?: string;
};
export type Snapshot = {
  schema_version?: number;
  collected_at: string;
  source: string;
  fx: { source: string; updated_at: string; rates: Record<string, number> };
  apps: SnapshotApp[];
  plans: SnapshotPlan[];
  regions: SnapshotRegion[];
  prices: SnapshotPrice[];
  failures: SnapshotMark[];
  unavailable?: SnapshotMark[];
};

export type RegionRef = {
  code: string;
  name: string;
  currency: string;
  area: Area | null;
  /** Set when the region's App Store list price excludes tax; null when it includes it. */
  tax: RegionTax | null;
};
export type RankedPrice = RegionRef & {
  rank: number;
  price: number;
  display_price: string;
  cny: number;
  usd: number;
  /** Percent above (+) or below (-) the US price of the same plan; null without a US price. */
  vs_us: number | null;
  observed_at: string;
  source_url: string;
  mark: "lowest" | "highest" | null;
  /**
   * Yearly plans only: percent saved against twelve months of the paired monthly
   * plan in the same region and currency; null when either price is not comparable.
   */
  vs_monthly: number | null;
};
/** Why a region has no comparable price for a plan. */
export type ExcludedReason =
  | "unavailable"
  | "missing"
  | "review"
  | "stale"
  | "failed"
  | "unchecked";
export type Excluded = RegionRef & {
  reason: ExcludedReason;
  observed_at: string | null;
  /** The local list price last read there, at `observed_at`; shown with its date, never ranked or converted. */
  last_price: string | null;
};
export type PlanRef = { id: string; label: string; period: "month" | "year" };
export type PlanBoard = {
  plan: PlanRef;
  prices: RankedPrice[];
  lowest: RankedPrice | null;
  highest: RankedPrice | null;
  us: RankedPrice | null;
  /** Percent saved buying in the cheapest instead of the most expensive region. */
  save_vs_highest: number | null;
  /** Percent saved buying in the cheapest region instead of the US. */
  save_vs_us: number | null;
  excluded: Excluded[];
  /** Yearly plans only: the monthly plan `vs_monthly` compares against. */
  monthly: PlanRef | null;
};
export type AppRef = {
  id: string;
  name: string;
  provider: string;
  app_store_id: string;
  store_url: string;
};
export type SnapshotMeta = {
  collected_at: string;
  source: string;
  fx: { source: string; updated_at: string };
  stale_days: number;
};
export type AppSummary = AppRef & {
  featured: PlanBoard | null;
  plans: (PlanRef & {
    lowest: RankedPrice | null;
    us: RankedPrice | null;
    regions: number;
  })[];
  unavailable: RegionRef[];
  /** When a price of this app was last read; apps may be collected at different times. */
  observed_at: string | null;
};
export type AppsResponse = SnapshotMeta & {
  apps: AppSummary[];
  regions: number;
};
export type AppDetailResponse = SnapshotMeta & {
  app: AppRef;
  featured: string | null;
  plans: PlanBoard[];
  unavailable: RegionRef[];
  failed: RegionRef[];
  /** When a price of this app was last read; `collected_at` is the snapshot's. */
  observed_at: string | null;
};
export type RegionsResponse = SnapshotMeta & {
  regions: (RegionRef & {
    apps: number;
    plans: number;
    /** Middle difference from the US over the plans priced in both, in percent; null for the US and below half of the plans. */
    vs_us: number | null;
    /** Plans whose lowest price is in this region. */
    lowest: number;
  })[];
};
export type RegionPlanPrice = {
  plan: PlanRef;
  price: RankedPrice | null;
  /** Comparable regions for this plan; `price.rank` is out of this many. */
  total: number;
  reason: ExcludedReason | null;
  /** Without a comparable price: the local list price last read, with its original time. */
  last: { display_price: string; observed_at: string } | null;
};
export type RegionDetailResponse = SnapshotMeta & {
  region: RegionRef;
  apps: {
    app: AppRef;
    status: "ok" | "unavailable" | "failed" | "unchecked";
    store_url: string;
    plans: RegionPlanPrice[];
  }[];
};

const DAY = 86_400_000;
const percent = (value: number) => Math.round(value * 100);

export function regionRef(region: SnapshotRegion): RegionRef {
  return {
    code: region.code,
    name: region.name,
    currency: region.currency,
    area: region.area && AREAS.includes(region.area) ? region.area : null,
    tax: regionTax(region.code),
  };
}

export function storeUrl(app: SnapshotApp, region = "us") {
  const slug = app.slug ? `${encodeURIComponent(app.slug)}/` : "";
  return `https://apps.apple.com/${region}/app/${slug}id${app.app_store_id}`;
}

function appRef(app: SnapshotApp): AppRef {
  return {
    id: app.id,
    name: app.name,
    provider: app.provider,
    app_store_id: app.app_store_id,
    store_url: storeUrl(app),
  };
}

const planRef = (plan: SnapshotPlan): PlanRef => ({
  id: plan.id,
  label: plan.label,
  period: plan.period,
});

function meta(data: Snapshot): SnapshotMeta {
  return {
    collected_at: data.collected_at,
    source: data.source,
    fx: { source: data.fx.source, updated_at: data.fx.updated_at },
    stale_days: STALE_DAYS,
  };
}

/** Rows from the former web channel are never part of an App Store comparison. */
const isStore = (row: { channel?: string }) => !row.channel || row.channel === "ios";

export function observedAt(row: SnapshotPrice, data: Snapshot) {
  return row.observed_at || data.collected_at;
}

/** A successful read that is still recent enough to compare. */
export function comparable(row: SnapshotPrice, data: Snapshot, now: number) {
  if (row.status !== "ok" || row.stale) return false;
  if (!Number.isFinite(row.price) || !Number.isFinite(row.cny) || !Number.isFinite(row.usd))
    return false;
  const at = Date.parse(observedAt(row, data));
  return Number.isFinite(at) && at <= now + 60_000 && now - at <= STALE_DAYS * DAY;
}

/** The newest successful read of any of the app's prices, however old. */
function lastObserved(data: Snapshot, app: string) {
  let latest: string | null = null;
  for (const row of data.prices) {
    if (row.app !== app || row.status !== "ok" || !isStore(row)) continue;
    const at = observedAt(row, data);
    if (Number.isFinite(Date.parse(at)) && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  }
  return latest;
}

const markKey = (app: string, region: string) => `${app}/${region}`;

/** The monthly plan paired with a yearly one by id: `pro-year` pairs with `pro-month`. */
export function monthlyPlan(data: Snapshot, plan: SnapshotPlan) {
  if (plan.period !== "year" || !plan.id.endsWith("-year")) return null;
  const id = plan.id.replace(/-year$/, "-month");
  return data.plans.find((p) => p.app === plan.app && p.id === id && p.period === "month") ?? null;
}

function marks(list: SnapshotMark[] | undefined) {
  return new Set((list ?? []).filter(isStore).map((m) => markKey(m.app, m.region)));
}

/** Every region's price for one plan, cheapest first; equal prices keep the configured order. */
export function planBoard(
  data: Snapshot,
  app: SnapshotApp,
  plan: SnapshotPlan,
  now: number,
): PlanBoard {
  const unavailable = marks(data.unavailable);
  const failed = marks(data.failures);
  const rows = new Map(
    data.prices
      .filter((p) => p.app === app.id && p.plan === plan.id && isStore(p))
      .map((p) => [p.region, p]),
  );
  const usable: { region: SnapshotRegion; row: SnapshotPrice }[] = [];
  const excluded: Excluded[] = [];
  for (const region of data.regions) {
    const row = rows.get(region.code);
    const key = markKey(app.id, region.code);
    if (row && comparable(row, data, now)) {
      usable.push({ region, row });
      continue;
    }
    const reason: ExcludedReason = unavailable.has(key)
      ? "unavailable"
      : row?.status === "missing" || row?.status === "review"
        ? row.status
        : row
          ? "stale"
          : failed.has(key)
            ? "failed"
            : "unchecked";
    excluded.push({
      ...regionRef(region),
      reason,
      observed_at: row?.status === "ok" ? observedAt(row, data) : null,
      last_price: (row?.status === "ok" && row.display_price) || null,
    });
  }
  usable.sort((a, b) => a.row.cny! - b.row.cny!);
  const monthly = monthlyPlan(data, plan);
  const monthlyRows = new Map(
    monthly
      ? data.prices
          .filter((p) => p.app === app.id && p.plan === monthly.id && isStore(p) && comparable(p, data, now))
          .map((p) => [p.region, p])
      : [],
  );
  const vsMonthly = (row: SnapshotPrice) => {
    const month = monthlyRows.get(row.region);
    if (!month || month.currency !== row.currency || !(month.price! > 0)) return null;
    return percent(1 - row.price! / (month.price! * 12));
  };
  const usCny = usable.find((u) => u.region.code === "us")?.row.cny;
  const prices: RankedPrice[] = usable.map(({ region, row }, index) => ({
    ...regionRef(region),
    rank: index + 1,
    price: row.price!,
    display_price: row.display_price || `${row.price} ${row.currency ?? region.currency}`,
    cny: row.cny!,
    usd: row.usd!,
    vs_us: usCny ? percent(row.cny! / usCny - 1) : null,
    observed_at: observedAt(row, data),
    source_url: row.source_url,
    mark:
      usable.length < 2 ? null : index === 0 ? "lowest" : index === usable.length - 1 ? "highest" : null,
    vs_monthly: vsMonthly(row),
  }));
  const lowest = prices[0] ?? null;
  const highest = prices.length > 1 ? prices[prices.length - 1] : null;
  const us = prices.find((p) => p.code === "us") ?? null;
  return {
    plan: planRef(plan),
    prices,
    lowest,
    highest,
    us,
    save_vs_highest: lowest && highest ? percent(1 - lowest.cny / highest.cny) : null,
    save_vs_us: lowest && us ? percent(1 - lowest.cny / us.cny) : null,
    excluded,
    monthly: monthly ? planRef(monthly) : null,
  };
}

const plansOf = (data: Snapshot, app: SnapshotApp) =>
  data.plans.filter((p) => p.app === app.id);

function featuredPlan(data: Snapshot, app: SnapshotApp) {
  const plans = plansOf(data, app);
  return plans.find((p) => p.id === app.featured) ?? plans[0] ?? null;
}

function regionsMarked(data: Snapshot, list: SnapshotMark[] | undefined, app: string) {
  const codes = marks(list);
  return data.regions.filter((r) => codes.has(markKey(app, r.code))).map(regionRef);
}

export function findApp(data: Snapshot, id: string) {
  return data.apps.find((a) => a.id === id) ?? null;
}
export function findPlan(data: Snapshot, app: string, id: string) {
  return data.plans.find((p) => p.app === app && p.id === id) ?? null;
}
export function findRegion(data: Snapshot, code: string) {
  return data.regions.find((r) => r.code === code) ?? null;
}

export function appsResponse(data: Snapshot, now: number): AppsResponse {
  return {
    ...meta(data),
    regions: data.regions.length,
    apps: data.apps.map((app) => {
      const featured = featuredPlan(data, app);
      return {
        ...appRef(app),
        featured: featured ? planBoard(data, app, featured, now) : null,
        plans: plansOf(data, app).map((plan) => {
          const board = planBoard(data, app, plan, now);
          return { ...planRef(plan), lowest: board.lowest, us: board.us, regions: board.prices.length };
        }),
        unavailable: regionsMarked(data, data.unavailable, app.id),
        observed_at: lastObserved(data, app.id),
      };
    }),
  };
}

/** Apps whose every price is too old to compare: they were read once, but not recently. */
export const staleApps = (list: Pick<AppsResponse, "apps">) =>
  list.apps.filter((app) => app.observed_at && app.plans.every((plan) => !plan.lowest));

export function appDetail(data: Snapshot, id: string, now: number): AppDetailResponse | null {
  const app = findApp(data, id);
  if (!app) return null;
  return {
    ...meta(data),
    app: appRef(app),
    featured: featuredPlan(data, app)?.id ?? null,
    plans: plansOf(data, app).map((plan) => planBoard(data, app, plan, now)),
    unavailable: regionsMarked(data, data.unavailable, app.id),
    failed: regionsMarked(data, data.failures, app.id),
    observed_at: lastObserved(data, app.id),
  };
}

export function regionsResponse(data: Snapshot, now: number): RegionsResponse {
  const boards = data.apps.flatMap((app) =>
    plansOf(data, app).map((plan) => ({ app: app.id, board: planBoard(data, app, plan, now) })),
  );
  const inUs = boards.filter((b) => b.board.us).length;
  return {
    ...meta(data),
    regions: data.regions.map((region) => {
      const priced = boards.filter((b) => b.board.prices.some((p) => p.code === region.code));
      const gaps = priced
        .flatMap((b) => b.board.prices.find((p) => p.code === region.code)!.vs_us ?? [])
        .sort((a, b) => a - b);
      const mid = gaps.length >> 1;
      return {
        ...regionRef(region),
        apps: new Set(priced.map((b) => b.app)).size,
        plans: priced.length,
        // A handful of plans says nothing about the region as a whole.
        vs_us:
          region.code === "us" || !gaps.length || gaps.length * 2 < inUs
            ? null
            : Math.round(gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2),
        lowest: priced.filter((b) => b.board.lowest!.code === region.code).length,
      };
    }),
  };
}

/** Regions from the lowest to the highest middle difference from the US; those without one are left out. */
export const regionsByPrice = (list: Pick<RegionsResponse, "regions">) =>
  list.regions
    .filter((r) => r.vs_us !== null)
    .sort((a, b) => a.vs_us! - b.vs_us! || b.lowest - a.lowest);

export function regionDetail(data: Snapshot, code: string, now: number): RegionDetailResponse | null {
  const region = findRegion(data, code);
  if (!region) return null;
  const unavailable = marks(data.unavailable);
  const failed = marks(data.failures);
  return {
    ...meta(data),
    region: regionRef(region),
    apps: data.apps.map((app) => {
      const key = markKey(app.id, code);
      const plans = plansOf(data, app).map((plan) => {
        const board = planBoard(data, app, plan, now);
        const excluded = board.excluded.find((e) => e.code === code);
        return {
          plan: planRef(plan),
          price: board.prices.find((p) => p.code === code) ?? null,
          total: board.prices.length,
          reason: excluded?.reason ?? null,
          last:
            excluded?.last_price && excluded.observed_at
              ? { display_price: excluded.last_price, observed_at: excluded.observed_at }
              : null,
        };
      });
      const status = unavailable.has(key)
        ? "unavailable"
        : plans.some((p) => p.price)
          ? "ok"
          : failed.has(key)
            ? "failed"
            : plans.some((p) => p.reason !== "unchecked")
              ? "ok"
              : "unchecked";
      return { app: appRef(app), status, store_url: storeUrl(app, code), plans };
    }),
  };
}

const STATUSES = new Set(["ok", "missing", "review"]);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isList = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.every(isRecord);
const isMarkList = (value: unknown) =>
  value === undefined || (isList(value) && value.every((m) => isText(m.app) && isText(m.region)));

/**
 * Push validation: the snapshot's shape, positive exchange rates, and every
 * price, area and "not listed" marker pointing at a listed app, plan or region.
 */
export function validSnapshot(value: unknown): value is Snapshot {
  if (!isRecord(value)) return false;
  const rates = isRecord(value.fx) ? value.fx.rates : undefined;
  if (
    value.schema_version !== 2 ||
    !isText(value.collected_at) ||
    !Number.isFinite(Date.parse(value.collected_at)) ||
    !isRecord(rates) ||
    !(Number(rates.CNY) > 0) ||
    !Object.values(rates).every((r) => typeof r === "number" && r > 0) ||
    ![value.apps, value.plans, value.regions, value.prices].every((list) => isList(list) && list.length > 0) ||
    !isList(value.failures) ||
    !isMarkList(value.unavailable)
  )
    return false;
  const apps = value.apps as Record<string, unknown>[];
  const plans = value.plans as Record<string, unknown>[];
  const regions = value.regions as Record<string, unknown>[];
  const appIds = new Set(apps.map((a) => a.id));
  const regionCodes = new Set(regions.map((r) => r.code));
  const planKeys = new Set(plans.map((p) => `${p.app}/${p.id}`));
  return (
    apps.every((a) => isText(a.id) && isText(a.name)) &&
    plans.every(
      (p) => appIds.has(p.app) && isText(p.id) && isText(p.label) && (p.period === "month" || p.period === "year"),
    ) &&
    regions.every(
      (r) => isText(r.code) && isText(r.name) && (r.area === undefined || AREAS.includes(r.area as Area)),
    ) &&
    (value.prices as Record<string, unknown>[]).every(
      (p) =>
        planKeys.has(`${p.app}/${p.plan}`) &&
        regionCodes.has(p.region) &&
        STATUSES.has(p.status as string) &&
        typeof p.source_url === "string" &&
        /^https:\/\//.test(p.source_url) &&
        (p.status !== "ok" || (typeof p.price === "number" && Number.isFinite(p.price))),
    ) &&
    ((value.unavailable ?? []) as Record<string, unknown>[]).every(
      (m) => appIds.has(m.app) && regionCodes.has(m.region),
    )
  );
}
