/**
 * App Store price history: which observations to record, and the views built
 * from the recorded rows.
 *
 * Only local-currency price changes are stored. Converted amounts always use
 * the current snapshot's exchange rates, so a trend shows App Store price
 * changes rather than exchange-rate movement. Pure functions, shared by the
 * Worker, server-rendered pages, the browser and tests.
 */
import {
  findApp,
  findPlan,
  regionRef,
  type PlanRef,
  type RegionRef,
  type Snapshot,
} from "./app-prices";

const DAY = 86_400_000;
/** How far back a ranking row shows that its price changed. */
export const RECENT_CHANGE_DAYS = 30;
/** Days drawn in the trend chart. */
export const TREND_DAYS = 90;

export type HistoryRow = {
  app: string;
  plan: string;
  region: string;
  observed_at: string;
  price: number;
  currency: string;
  display_price: string;
};
export type HistoryPoint = { at: string; price: number; display_price: string };
export type RegionHistory = RegionRef & {
  /** Converted amount of one local-currency unit at the current exchange rate. */
  cny_rate: number;
  usd_rate: number;
  /** Oldest first. */
  points: HistoryPoint[];
};
export type PriceChange = RegionRef & {
  at: string;
  from: HistoryPoint;
  to: HistoryPoint;
  /** Percent change of the local price. */
  pct: number;
};
export type PriceHistoryResponse = {
  app: string;
  plan: PlanRef;
  /** Earliest recorded observation of this plan, or null before the first record. */
  since: string | null;
  fx_updated_at: string;
  regions: RegionHistory[];
  /** Newest first. */
  changes: PriceChange[];
};

const key = (row: { app: string; plan: string; region: string }) => `${row.app}/${row.plan}/${row.region}`;
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Rows of a snapshot worth recording: successful, current App Store reads. */
export function snapshotRows(data: Snapshot): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (const row of data.prices) {
    if (row.status !== "ok" || row.stale || (row.channel && row.channel !== "ios")) continue;
    if (!Number.isFinite(row.price) || !row.currency || !row.display_price) continue;
    const at = row.observed_at || data.collected_at;
    if (!Number.isFinite(Date.parse(at))) continue;
    rows.push({
      app: row.app,
      plan: row.plan,
      region: row.region,
      observed_at: at,
      price: row.price!,
      currency: row.currency,
      display_price: row.display_price,
    });
  }
  return rows;
}

/**
 * Rows to insert: a price is recorded when it differs from the latest recorded
 * one (or none exists) and was observed after it. Repeated observations of an
 * unchanged price add nothing.
 */
export function historyChanges(latest: HistoryRow[], data: Snapshot): HistoryRow[] {
  const previous = new Map(latest.map((row) => [key(row), row]));
  return snapshotRows(data).filter((row) => {
    const last = previous.get(key(row));
    if (!last) return true;
    if (Date.parse(row.observed_at) <= Date.parse(last.observed_at)) return false;
    return last.price !== row.price || last.currency !== row.currency;
  });
}

function rate(data: Snapshot, from: string, to: "CNY" | "USD") {
  const rates = data.fx.rates;
  return rates[from] && rates[to] ? rates[to] / rates[from] : 0;
}

/** The history of one plan across the snapshot's regions; null for an unknown app or plan. */
export function historyResponse(
  data: Snapshot,
  appId: string,
  planId: string,
  rows: HistoryRow[],
): PriceHistoryResponse | null {
  const app = findApp(data, appId);
  const plan = app && findPlan(data, app.id, planId);
  if (!app || !plan) return null;
  const byRegion = new Map<string, HistoryRow[]>();
  for (const row of rows)
    if (row.app === app.id && row.plan === plan.id)
      byRegion.set(row.region, [...(byRegion.get(row.region) ?? []), row]);
  const regions: RegionHistory[] = [];
  const changes: PriceChange[] = [];
  let since: string | null = null;
  for (const region of data.regions) {
    const list = (byRegion.get(region.code) ?? [])
      .filter((row) => row.currency === region.currency)
      .sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at));
    if (!list.length) continue;
    const points = list.map((row) => ({ at: row.observed_at, price: row.price, display_price: row.display_price }));
    const ref = regionRef(region);
    regions.push({
      ...ref,
      cny_rate: rate(data, region.currency, "CNY"),
      usd_rate: rate(data, region.currency, "USD"),
      points,
    });
    if (!since || Date.parse(points[0].at) < Date.parse(since)) since = points[0].at;
    for (let i = 1; i < points.length; i++)
      changes.push({
        ...ref,
        at: points[i].at,
        from: points[i - 1],
        to: points[i],
        pct: round(((points[i].price - points[i - 1].price) / points[i - 1].price) * 100),
      });
  }
  changes.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.code.localeCompare(b.code));
  return {
    app: app.id,
    plan: { id: plan.id, label: plan.label, period: plan.period },
    since,
    fx_updated_at: data.fx.updated_at,
    regions,
    changes,
  };
}

/** Latest change per region within RECENT_CHANGE_DAYS, for marking ranking rows. */
export function recentChanges(history: PriceHistoryResponse, now: number) {
  const recent = new Map<string, PriceChange>();
  for (const change of history.changes)
    if (now - Date.parse(change.at) <= RECENT_CHANGE_DAYS * DAY && !recent.has(change.code))
      recent.set(change.code, change);
  return recent;
}

/**
 * The newest changes observed together: the latest one and those within a day
 * before it, since one App Store repricing usually covers several regions.
 */
export function lastChanges(history: Pick<PriceHistoryResponse, "changes">): PriceChange[] {
  const latest = history.changes[0];
  return latest ? history.changes.filter((c) => Date.parse(latest.at) - Date.parse(c.at) < DAY) : [];
}

export type TrendPoint = { day: string; lowest: number | null; median: number | null; us: number | null };

/**
 * Daily lowest, median and US price over the last `days` days, converted at
 * the current rate. A region counts from its first record; the price in force
 * on a day is its latest record up to the end of that day. Days on which fewer
 * than half of the regions had a record stay empty: a lowest or median price of
 * a few regions is not comparable with one of them all.
 */
export function trendSeries(
  history: PriceHistoryResponse,
  currency: "CNY" | "USD",
  now: number,
  days = TREND_DAYS,
): TrendPoint[] {
  const today = Math.floor(now / DAY) * DAY;
  const series: TrendPoint[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const start = today - d * DAY;
    const end = start + DAY;
    const recorded = history.regions.filter((r) => Date.parse(r.points[0].at) < end).length;
    if (!recorded || recorded * 2 < history.regions.length) {
      series.push({ day: new Date(start).toISOString().slice(0, 10), lowest: null, median: null, us: null });
      continue;
    }
    const values: number[] = [];
    let us: number | null = null;
    for (const region of history.regions) {
      let point: HistoryPoint | null = null;
      for (const p of region.points) if (Date.parse(p.at) < end) point = p;
      if (!point) continue;
      const value = round(point.price * (currency === "USD" ? region.usd_rate : region.cny_rate), 2);
      if (!value) continue;
      values.push(value);
      if (region.code === "us") us = value;
    }
    values.sort((a, b) => a - b);
    const mid = values.length >> 1;
    series.push({
      day: new Date(start).toISOString().slice(0, 10),
      lowest: values.length ? values[0] : null,
      median: values.length ? (values.length % 2 ? values[mid] : round((values[mid - 1] + values[mid]) / 2, 2)) : null,
      us,
    });
  }
  return series;
}

/** Changes listed by the change feed: the API, the changes page and the RSS feed. */
export const CHANGE_FEED_ITEMS = 200;

export type FeedChange = PriceChange & {
  app: { id: string; name: string };
  plan: PlanRef;
  /** The new local price converted at the current rate; null without a rate. */
  cny: number | null;
  usd: number | null;
};
export type ChangesResponse = {
  collected_at: string;
  fx: { source: string; updated_at: string };
  /** Earliest recorded observation of any plan, or null before the first record. */
  since: string | null;
  changes: FeedChange[];
};

/** Recorded local-price changes of every registered app and plan, newest first. Baselines are not changes. */
export function changeFeed(data: Snapshot, rows: HistoryRow[], limit = CHANGE_FEED_ITEMS): ChangesResponse {
  const changes: FeedChange[] = [];
  let since: string | null = null;
  for (const app of data.apps)
    for (const plan of data.plans.filter((p) => p.app === app.id)) {
      const history = historyResponse(data, app.id, plan.id, rows);
      if (!history) continue;
      if (history.since && (!since || Date.parse(history.since) < Date.parse(since))) since = history.since;
      for (const change of history.changes) {
        const region = history.regions.find((r) => r.code === change.code)!;
        changes.push({
          ...change,
          app: { id: app.id, name: app.name },
          plan: history.plan,
          cny: region.cny_rate ? round(change.to.price * region.cny_rate, 2) : null,
          usd: region.usd_rate ? round(change.to.price * region.usd_rate, 2) : null,
        });
      }
    }
  changes.sort(
    (a, b) =>
      Date.parse(b.at) - Date.parse(a.at) ||
      a.app.id.localeCompare(b.app.id) ||
      a.plan.id.localeCompare(b.plan.id) ||
      a.code.localeCompare(b.code),
  );
  return {
    collected_at: data.collected_at,
    fx: { source: data.fx.source, updated_at: data.fx.updated_at },
    since,
    changes: changes.slice(0, limit),
  };
}
