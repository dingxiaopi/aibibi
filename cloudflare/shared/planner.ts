/**
 * Savings planner (/planner): pick a tier, the apps you use, the App Store regions
 * you can buy in and a billing period; get each app's cheapest region, the total,
 * and how much a year that saves against buying the same plans in the US.
 *
 * Works only on the tier response, so the ranking rules apply unchanged: a price
 * counts only when it is `ok`, recent and not in the future. Apps without a plan in
 * the tier and period, or without a comparable price in the chosen regions, are
 * listed with the reason and left out of the totals. Yearly prices are never
 * derived from monthly ones; a monthly plan's year is twelve of its own months.
 *
 * The whole state lives in the query string so a result can be shared:
 * `/planner?tier=main&period=month&apps=chatgpt,claude:max-month&regions=tr,ng`.
 */
import { DEFAULT_TIER, findTier, type Period, type TierResponse } from "./plan-tiers";
import type { AppRef, Excluded, ExcludedReason, PlanRef, RankedPrice } from "./app-prices";
import { dollars, yuan } from "./app-store-meta";
import type { Dict, Lang } from "./i18n";
import { SITE_NAME, SITE_NAME_EN } from "./site";

export const PLANNER_PATH = "/planner";
/** Apps selected when the link names none. */
export const DEFAULT_APPS = ["chatgpt", "claude", "gemini"];
const ID = /^[a-z0-9-]{1,40}$/;
const MAX_ITEMS = 60;

/** One chosen app; `plan` picks among several plans of the same tier and period. */
export type PlannerPick = { app: string; plan: string | null };
export type PlannerState = {
  tier: string;
  period: Period;
  picks: PlannerPick[];
  /** Regions the reader can buy in; empty means every region. */
  regions: string[];
};

const list = (value: string | null) =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, MAX_ITEMS);

/** Reads a query string leniently: unknown or malformed values fall back to defaults. */
export function parsePlannerQuery(search: string | URLSearchParams): PlannerState {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  const tier = findTier(q.get("tier") ?? "")?.id ?? DEFAULT_TIER;
  const period: Period = q.get("period") === "year" ? "year" : "month";
  const seen = new Set<string>();
  const picks: PlannerPick[] = [];
  for (const item of q.has("apps") ? list(q.get("apps")) : DEFAULT_APPS) {
    const [app, plan] = item.split(":");
    if (!ID.test(app) || seen.has(app)) continue;
    seen.add(app);
    picks.push({ app, plan: plan && ID.test(plan) ? plan : null });
  }
  const regions = [...new Set(list(q.get("regions")).filter((r) => /^[a-z]{2}$/.test(r)))];
  return { tier, period, picks, regions };
}

/** The canonical query string of a state, defaults left out; "" for the default state. */
export function plannerQuery(state: PlannerState) {
  const parts: string[] = [];
  if (state.tier !== DEFAULT_TIER) parts.push(`tier=${state.tier}`);
  if (state.period !== "month") parts.push(`period=${state.period}`);
  const apps = state.picks.map((p) => (p.plan ? `${p.app}:${p.plan}` : p.app)).join(",");
  if (apps !== DEFAULT_APPS.join(",")) parts.push(`apps=${apps}`);
  if (state.regions.length) parts.push(`regions=${state.regions.join(",")}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export type PlannerStatus = "ok" | "no-plan" | "no-price";
export type PlannerLine = {
  app: AppRef;
  status: PlannerStatus;
  /** This app's plans in the tier and period, config order. */
  options: PlanRef[];
  plan: PlanRef | null;
  /** Cheapest comparable price among the chosen regions. */
  best: RankedPrice | null;
  /** Comparable US price of the same plan, the reference for savings. */
  us: RankedPrice | null;
  /** Converted cost of twelve months (monthly × 12, or the yearly price). */
  year: { cny: number; usd: number } | null;
  /** Yearly saving against the US; null without both prices. */
  saving: { cny: number; usd: number } | null;
  /** Chosen regions without a comparable price, with the reason (only when regions are chosen). */
  skipped: Excluded[];
};
export type PlannerTotals = {
  /** Lines with a comparable price; only these are added up. */
  counted: number;
  /** One billing period (a month or a year) of every counted line. */
  period: { cny: number; usd: number };
  year: { cny: number; usd: number };
  /** Lines that also have a US price; savings cover only these. */
  compared: number;
  us_year: { cny: number; usd: number };
  saving_year: { cny: number; usd: number };
  /** Percent saved against the US over the compared lines; null when none. */
  saving_pct: number | null;
};
export type PlannerResult = {
  state: PlannerState;
  lines: PlannerLine[];
  totals: PlannerTotals;
  /** Chosen region codes that exist in the snapshot. */
  regions: string[];
  /** Apps that can be picked: every app with a plan in this tier and period. */
  available: AppRef[];
};

const round = (n: number) => Math.round(n * 100) / 100;
const months = (period: Period) => (period === "month" ? 12 : 1);
const add = (a: { cny: number; usd: number }, b: { cny: number; usd: number }) => ({
  cny: a.cny + b.cny,
  usd: a.usd + b.usd,
});
const rounded = (v: { cny: number; usd: number }) => ({ cny: round(v.cny), usd: round(v.usd) });

/** Planner result for a state against the tier response of `state.tier`. */
export function plannerResult(res: TierResponse, input: PlannerState): PlannerResult {
  const period = input.period;
  // Known regions only, in snapshot order, so equal choices share one link.
  const wanted = new Set(input.regions);
  const regions = res.regions.map((r) => r.code).filter((c) => wanted.has(c));
  const allowed = regions.length ? new Set(regions) : null;
  const boardsOf = (app: string) =>
    res.apps.find((a) => a.app.id === app)?.plans.filter((b) => b.plan.period === period) ?? [];
  const known = new Set(res.apps.map((a) => a.app.id));
  // Unknown apps are dropped; a plan outside this tier and period falls back to the app's first one.
  const picks = input.picks
    .filter((p) => known.has(p.app))
    .map((p) => {
      const boards = boardsOf(p.app);
      const keep = p.plan && boards.slice(1).some((b) => b.plan.id === p.plan);
      return { app: p.app, plan: keep ? p.plan : null };
    });
  const lines: PlannerLine[] = picks.map((pick) => {
    const app = res.apps.find((a) => a.app.id === pick.app)!.app;
    const boards = boardsOf(pick.app);
    const board = boards.find((b) => b.plan.id === pick.plan) ?? boards[0] ?? null;
    const base = { app, options: boards.map((b) => b.plan), skipped: [] as Excluded[] };
    if (!board)
      return { ...base, status: "no-plan", plan: null, best: null, us: null, year: null, saving: null };
    // Board prices are cheapest first, so the first allowed one is the cheapest.
    const best = board.prices.find((p) => !allowed || allowed.has(p.code)) ?? null;
    const skipped = allowed ? board.excluded.filter((e) => allowed.has(e.code)) : [];
    const us = board.us;
    const n = months(period);
    const year = best ? { cny: round(best.cny * n), usd: round(best.usd * n) } : null;
    const saving =
      best && us ? { cny: round((us.cny - best.cny) * n), usd: round((us.usd - best.usd) * n) } : null;
    return {
      ...base,
      skipped,
      status: best ? "ok" : "no-price",
      plan: board.plan,
      best,
      us,
      year,
      saving,
    };
  });
  const zero = { cny: 0, usd: 0 };
  let total = zero;
  let usYear = zero;
  let saving = zero;
  let compared = 0;
  const n = months(period);
  for (const line of lines) {
    if (!line.best) continue;
    total = add(total, line.best);
    if (line.us && line.saving) {
      compared += 1;
      usYear = add(usYear, { cny: line.us.cny * n, usd: line.us.usd * n });
      saving = add(saving, line.saving);
    }
  }
  const counted = lines.filter((l) => l.best).length;
  return {
    state: { ...input, picks, regions },
    lines,
    regions,
    available: res.apps.filter((a) => a.plans.some((b) => b.plan.period === period)).map((a) => a.app),
    totals: {
      counted,
      period: rounded(total),
      year: rounded({ cny: total.cny * n, usd: total.usd * n }),
      compared,
      us_year: rounded(usYear),
      saving_year: rounded(saving),
      saving_pct: compared && usYear.cny > 0 ? Math.round((saving.cny / usYear.cny) * 100) : null,
    },
  };
}

export const PERIOD_NAMES: Record<Period, string> = { month: "月付", year: "年付" };

/** Why an app adds nothing to the total. `tierName` is the tier's name in `lang`. */
export function statusText(line: PlannerLine, tierName: string, period: Period, regions: number, lang: Lang = "zh") {
  if (lang === "en") {
    if (line.status === "no-plan") return `${line.app.name} has no ${period === "year" ? "yearly" : "monthly"} ${tierName} tier plan`;
    if (line.status === "no-price")
      return regions ? "None of your regions has a comparable price" : "No comparable App Store price";
    return "";
  }
  if (line.status === "no-plan") return `${line.app.name} 没有${tierName}档${PERIOD_NAMES[period]}套餐`;
  if (line.status === "no-price")
    return regions ? "你选的地区都没有可比价格" : "暂无可比较的 App Store 价格";
  return "";
}

export function plannerMeta(result: PlannerResult | null, tierName?: string, lang: Lang = "zh") {
  if (lang === "en") {
    const { totals } = result ?? {};
    const summary =
      result && totals && totals.counted && tierName
        ? ` Current set (${tierName} tier, ${result.state.period === "year" ? "yearly" : "monthly"}: ${result.lines
            .filter((l) => l.best)
            .map((l) => l.app.name)
            .join(", ")}) costs about ${dollars(totals.year.usd)} a year${
            totals.compared && totals.saving_year.usd > 0 ? `, about ${dollars(totals.saving_year.usd)} less than in the US` : ""
          }.`
        : "";
    return {
      title: `AI subscription savings planner · find the cheapest regions for your apps · ${SITE_NAME_EN}`,
      description: `Pick a tier, the AI apps you use and the App Store regions you can buy in: see each app's cheapest region and price, the total, and how much a year you save against the US. Only recent, successfully collected public list prices are used, with their observation times.${summary}`,
    };
  }
  const title = `AI 订阅省钱计算器 · 选几款 App，算出最便宜的地区组合 · ${SITE_NAME}`;
  const { totals } = result ?? {};
  const summary =
    result && totals && totals.counted && tierName
      ? `当前组合（${tierName}档${PERIOD_NAMES[result.state.period]}，${result.lines
          .filter((l) => l.best)
          .map((l) => l.app.name)
          .join("、")}）一年约 ${yuan(totals.year.cny)}${
          totals.compared && totals.saving_year.cny > 0 ? `，比美区省约 ${yuan(totals.saving_year.cny)}` : ""
        }。`
      : "";
  return {
    title,
    description: `选档位、要用的 AI App 和你能用的 App Store 地区，给出每款 App 最便宜的地区和价格、合计费用，以及和美区相比一年能省多少；只用近期采集成功的公开标价，保留观察时间。${summary}`,
  };
}

export const REASON_SHORT: Record<ExcludedReason, string> = {
  unavailable: "未上架",
  missing: "缺价",
  review: "待核对",
  stale: "过期",
  failed: "采集失败",
  unchecked: "未采集",
};
export const REASON_SHORT_I18N: Dict<Record<ExcludedReason, string>> = {
  zh: REASON_SHORT,
  en: {
    unavailable: "not offered",
    missing: "missing",
    review: "needs review",
    stale: "stale",
    failed: "failed",
    unchecked: "not collected",
  },
};

export type SingleRegion = {
  region: Pick<RankedPrice, "code" | "name" | "tax">;
  /** A year of every counted app, all bought in this region. */
  year: { cny: number; usd: number };
};

/**
 * One Apple Account belongs to one region, so buying each app where it is
 * cheapest can take several accounts. The regions (among the chosen ones) where
 * every counted app has a comparable price, cheapest total first; empty when no
 * region has them all or when there are fewer than two apps.
 */
export function singleRegions(res: TierResponse, result: PlannerResult): SingleRegion[] {
  const counted = result.lines.filter((l) => l.best && l.plan);
  if (counted.length < 2) return [];
  const boards = counted.map(
    (l) => res.apps.find((a) => a.app.id === l.app.id)!.plans.find((b) => b.plan.id === l.plan!.id)!,
  );
  const n = months(result.state.period);
  const allowed = new Set(result.regions);
  return boards[0].prices
    .filter((p) => !allowed.size || allowed.has(p.code))
    .flatMap(({ code, name, tax }) => {
      const prices = boards.flatMap((b) => b.prices.find((p) => p.code === code) ?? []);
      if (prices.length < boards.length) return [];
      const sum = prices.reduce<{ cny: number; usd: number }>(add, { cny: 0, usd: 0 });
      return [{ region: { code, name, tax }, year: rounded({ cny: sum.cny * n, usd: sum.usd * n }) }];
    })
    .sort((a, b) => a.year.cny - b.year.cny);
}

export type ExtraCost = {
  /** A year of every counted app with the extra cost on purchases outside the US. */
  year: { cny: number; usd: number };
  /** Net saving against the US over the lines that have a US price. */
  saving: { cny: number; usd: number };
  /** Apps that are no longer cheaper than the US once the extra cost is added. */
  notWorth: AppRef[];
  /** The year when those are bought in the US instead. */
  mixed: { cny: number; usd: number };
};

/** The reader's own premium (percent) applied to everything not bought in the US. */
export function plannerExtra(result: PlannerResult, extra: number): ExtraCost {
  const n = months(result.state.period);
  const zero = { cny: 0, usd: 0 };
  let year = zero;
  let saving = zero;
  let mixed = zero;
  const notWorth: AppRef[] = [];
  for (const { best, us, app } of result.lines) {
    if (!best) continue;
    const factor = best.code === "us" ? n : n * (1 + extra / 100);
    const cost = { cny: best.cny * factor, usd: best.usd * factor };
    year = add(year, cost);
    const inUs = us && best.code !== "us" && cost.cny >= us.cny * n;
    mixed = add(mixed, inUs ? { cny: us.cny * n, usd: us.usd * n } : cost);
    if (inUs) notWorth.push(app);
    if (us) saving = add(saving, { cny: us.cny * n - cost.cny, usd: us.usd * n - cost.usd });
  }
  return { year: rounded(year), saving: rounded(saving), notWorth, mixed: rounded(mixed) };
}
