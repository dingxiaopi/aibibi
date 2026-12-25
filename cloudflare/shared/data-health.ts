/**
 * Public data health: for every app and region, which registered plans have no
 * comparable price and why, computed from the same snapshot and the same
 * comparability rules as the rankings (`planBoard`). Nothing is estimated; the
 * original observation and attempt times are reported as recorded.
 */
import {
  STALE_DAYS,
  planBoard,
  type PlanRef,
  type Snapshot,
  type SnapshotMeta,
  type SnapshotPrice,
} from "./app-prices";
import { SITE_NAME, SITE_NAME_EN } from "./site";
import type { Dict, Lang } from "./i18n";

export const HEALTH_API = "/api/data-health";
export const HEALTH_PATH = "/data-health";

/** Per plan and region: a comparable price, or why there is none. */
export type HealthKind = "ok" | "unavailable" | "missing" | "review" | "stale" | "failed" | "unchecked";
/** Kinds a reader may want to act on or wait for; `ok` and `unavailable` are definite answers. */
export const ISSUE_KINDS = ["failed", "stale", "review", "missing", "unchecked"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
export type HealthCounts = Record<HealthKind, number>;

export const KIND_NAMES: Record<HealthKind, string> = {
  ok: "可比价格",
  unavailable: "未上架",
  missing: "缺价",
  review: "待核对",
  stale: "价格过期",
  failed: "采集失败",
  unchecked: "尚未采集",
};
export const KIND_NAMES_I18N: Dict<Record<HealthKind, string>> = {
  zh: KIND_NAMES,
  en: {
    ok: "Comparable",
    unavailable: "Not offered",
    missing: "Missing",
    review: "Needs review",
    stale: "Stale",
    failed: "Failed",
    unchecked: "Not checked",
  },
};

export type HealthIssue = {
  app: { id: string; name: string };
  region: { code: string; name: string };
  kind: IssueKind;
  plans: PlanRef[];
  /** Plain-language reason. */
  reason: string;
  /** Prices the App Store page showed for a plan that needs review, as displayed. */
  candidates: string[];
  /** Observation time of the retained (not compared) price, if any. */
  observed_at: string | null;
  /** When this page was last attempted. */
  attempted_at: string | null;
};
export type HealthApp = {
  app: { id: string; name: string };
  counts: HealthCounts;
  /** Plan × region slots: registered plans times regions. */
  total: number;
  /** Most recent check of any of this app's pages. */
  checked_at: string | null;
  /** Oldest observation among the app's comparable prices. */
  oldest_observed_at: string | null;
  /** When the first of those prices becomes too old to rank; null without a comparable price. */
  expires_at: string | null;
};
export type HealthRegion = {
  code: string;
  name: string;
  counts: HealthCounts;
  total: number;
};
export type DataHealthResponse = SnapshotMeta & {
  counts: HealthCounts;
  total: number;
  apps: HealthApp[];
  regions: HealthRegion[];
  issues: HealthIssue[];
};

type Row = SnapshotPrice & {
  error?: string;
  candidates?: { display_price?: string }[];
};

const empty = (): HealthCounts => ({
  ok: 0,
  unavailable: 0,
  missing: 0,
  review: 0,
  stale: 0,
  failed: 0,
  unchecked: 0,
});

/** A short public reason for a failed page, from the collector's error text. */
export function failureReason(error: string | undefined) {
  const text = (error ?? "").toLowerCase();
  if (!text) return "页面读取失败";
  if (/timed? ?out|timeout/.test(text)) return "App Store 页面超时";
  const http = /http error (\d{3})|\b(\d{3})\b.*(?:forbidden|too many|not found|unavailable)/.exec(text);
  if (http) {
    const status = http[1] ?? http[2];
    return status === "429" ? "App Store 限制访问频率（HTTP 429）" : `App Store 返回 HTTP ${status}`;
  }
  if (/reset|refused|urlopen|name or service|nodename|ssl|connection|network|eof/.test(text))
    return "网络连接失败";
  if (text.includes("其他地区或页面")) return "App Store 返回了其他地区或页面";
  if (text.includes("应用内购买")) return "页面没有可读取的应用内购买列表";
  return "页面读取失败";
}

/** English for every reason text `healthResponse` writes (the API keeps the Chinese text). */
const REASONS_EN: [RegExp, string][] = [
  [/^页面读取失败/, "The page could not be read"],
  [/^App Store 页面超时/, "The App Store page timed out"],
  [/^App Store 限制访问频率（HTTP 429）/, "The App Store limited requests (HTTP 429)"],
  [/^App Store 返回 HTTP (\d{3})/, "The App Store returned HTTP $1"],
  [/^网络连接失败/, "The network connection failed"],
  [/^App Store 返回了其他地区或页面/, "The App Store returned another region or page"],
  [/^页面没有可读取的应用内购买列表/, "The page has no readable in-app purchase list"],
  [/^超过 (\d+) 天没有取得新价格/, "No new price for more than $1 days"],
  [/^页面上同一套餐有多个不同价格，不猜测取哪个/, "The page shows several prices for this plan; none is guessed"],
  [/^App Store 页面的应用内购买列表里没有这个套餐/, "The plan is not in the App Store page's in-app purchase list"],
  [/^还没有采集过这个页面/, "This page has not been collected yet"],
];
const RETAINED = "；保留上次价格，不参与排行";

export function healthReasonEn(reason: string) {
  const retained = reason.endsWith(RETAINED);
  const text = retained ? reason.slice(0, -RETAINED.length) : reason;
  const rule = REASONS_EN.find(([pattern]) => pattern.test(text));
  if (!rule) return reason;
  return text.replace(rule[0], rule[1]) + (retained ? "; the last price is kept but not ranked" : "");
}

const latest = (values: (string | undefined | null)[]) => {
  let best: string | null = null;
  for (const value of values)
    if (value && Number.isFinite(Date.parse(value)) && (!best || Date.parse(value) > Date.parse(best))) best = value;
  return best;
};
const earliest = (values: string[]) =>
  values.reduce<string | null>((a, b) => (!a || Date.parse(b) < Date.parse(a) ? b : a), null);

const isStore = (row: { channel?: string }) => !row.channel || row.channel === "ios";
const issueOrder = (kind: IssueKind) => ISSUE_KINDS.indexOf(kind);

export function healthResponse(data: Snapshot, now: number): DataHealthResponse {
  const failures = new Map<string, (typeof data.failures)[number]>(
    data.failures.filter(isStore).map((f) => [`${f.app}/${f.region}`, f]),
  );
  const rows = new Map<string, Row>(
    (data.prices as Row[]).filter(isStore).map((p) => [`${p.app}/${p.plan}/${p.region}`, p]),
  );
  const unavailable = new Map<string, (typeof data.failures)[number]>(
    (data.unavailable ?? []).filter(isStore).map((u) => [`${u.app}/${u.region}`, u]),
  );
  const regionCounts = new Map(data.regions.map((r) => [r.code, empty()]));
  const totals = empty();
  const issues: HealthIssue[] = [];
  const apps: HealthApp[] = [];

  for (const app of data.apps) {
    const plans = data.plans.filter((p) => p.app === app.id);
    const counts = empty();
    // kind per plan for each region of this app
    const perRegion = new Map<string, { kind: HealthKind; plan: PlanRef; row?: Row }[]>();
    const observed: string[] = [];
    for (const plan of plans) {
      const board = planBoard(data, app, plan, now);
      for (const price of board.prices) {
        perRegion.set(price.code, [...(perRegion.get(price.code) ?? []), { kind: "ok", plan: board.plan }]);
        observed.push(price.observed_at);
      }
      for (const excluded of board.excluded) {
        const key = `${app.id}/${excluded.code}`;
        // A retained price whose page failed this time is a failure, not just an old price.
        const kind: HealthKind =
          excluded.reason === "stale" && failures.has(key) ? "failed" : excluded.reason;
        perRegion.set(excluded.code, [
          ...(perRegion.get(excluded.code) ?? []),
          { kind, plan: board.plan, row: rows.get(`${app.id}/${plan.id}/${excluded.code}`) },
        ]);
      }
    }
    for (const region of data.regions) {
      const slots = perRegion.get(region.code) ?? [];
      const byRegion = regionCounts.get(region.code)!;
      for (const { kind } of slots) {
        counts[kind]++;
        byRegion[kind]++;
        totals[kind]++;
      }
      const key = `${app.id}/${region.code}`;
      const failure = failures.get(key);
      for (const kind of ISSUE_KINDS) {
        const matching = slots.filter((s) => s.kind === kind);
        if (!matching.length) continue;
        const withRow = matching.find((s) => s.row)?.row;
        const reason =
          kind === "failed"
            ? `${failureReason(failure?.error ?? withRow?.error)}${withRow ? RETAINED : ""}`
            : kind === "stale"
              ? `超过 ${STALE_DAYS} 天没有取得新价格`
              : kind === "review"
                ? "页面上同一套餐有多个不同价格，不猜测取哪个"
                : kind === "missing"
                  ? "App Store 页面的应用内购买列表里没有这个套餐"
                  : "还没有采集过这个页面";
        const candidates =
          kind === "review"
            ? [
                ...new Set(
                  matching.flatMap((s) =>
                    (s.row?.candidates ?? []).map((c) => c.display_price ?? "").filter(Boolean),
                  ),
                ),
              ]
            : [];
        issues.push({
          app: { id: app.id, name: app.name },
          region: { code: region.code, name: region.name },
          kind,
          plans: matching.map((s) => s.plan),
          reason,
          candidates,
          observed_at:
            kind === "failed" || kind === "stale"
              ? (latest(matching.map((s) => (s.row?.status === "ok" ? s.row.observed_at : null))) ?? null)
              : null,
          attempted_at:
            latest([failure?.attempted_at, ...matching.map((s) => s.row?.attempted_at ?? s.row?.observed_at)]) ??
            null,
        });
      }
    }
    const checks = [
      ...(data.prices as Row[]).filter((p) => p.app === app.id && isStore(p)).map((p) => p.attempted_at ?? p.observed_at),
      ...[...failures.values()].filter((f) => f.app === app.id).map((f) => f.attempted_at),
      ...[...unavailable.values()].filter((u) => u.app === app.id).map((u) => u.checked_at),
    ];
    apps.push({
      app: { id: app.id, name: app.name },
      counts,
      total: plans.length * data.regions.length,
      checked_at: latest(checks),
      oldest_observed_at: earliest(observed),
      expires_at: observed.length
        ? new Date(Date.parse(earliest(observed)!) + STALE_DAYS * 86_400_000).toISOString()
        : null,
    });
  }
  issues.sort(
    (a, b) =>
      issueOrder(a.kind) - issueOrder(b.kind) ||
      data.apps.findIndex((x) => x.id === a.app.id) - data.apps.findIndex((x) => x.id === b.app.id) ||
      a.region.name.localeCompare(b.region.name, "zh-CN"),
  );
  const total = apps.reduce((sum, a) => sum + a.total, 0);
  return {
    collected_at: data.collected_at,
    source: data.source,
    fx: { source: data.fx.source, updated_at: data.fx.updated_at },
    stale_days: STALE_DAYS,
    counts: totals,
    total,
    apps,
    regions: data.regions.map((r) => {
      const counts = regionCounts.get(r.code)!;
      return { code: r.code, name: r.name, counts, total: data.plans.length };
    }),
    issues,
  };
}

/** Slots that need attention: everything but comparable prices and definite "not offered" answers. */
export const issueCount = (counts: HealthCounts) => ISSUE_KINDS.reduce((sum, k) => sum + counts[k], 0);

export function healthMeta(res: DataHealthResponse, lang: Lang = "zh") {
  const open = issueCount(res.counts);
  if (lang === "en")
    return {
      title: `Data health · missing, unverified and failed prices · ${SITE_NAME_EN}`,
      description: `Collection status of App Store prices for every app and region: ${res.counts.ok} comparable prices and ${open} missing, needing review, stale or failed, with the reason and the latest check. No price is guessed and original observation times are kept.`,
    };
  return {
    title: `数据健康 · 缺价、待核对与采集失败 · ${SITE_NAME}`,
    description: `各 App、各地区 App Store 价格的采集状态：${res.counts.ok} 个可比价格，${open} 个缺价、待核对、过期或采集失败，附原因和最近采集时间。不猜价，保留原观察时间。`,
  };
}
