/**
 * Text of the shareable price cards on a plan page.
 *
 * Pure: the browser draws whatever this returns, and tests check it. Every number
 * comes from compared prices on the board; a card that would need a missing price
 * is not offered (null) instead of being filled in.
 */
import type { PlanBoard, RankedPrice } from "./app-prices";
import { beijingTime, money, planName } from "./app-store-meta";
import type { FeedChange } from "./price-history";

export type ShareStyle = "lowest" | "compare";
export type ShareCurrency = "CNY" | "USD";

export type ShareBar = { name: string; amount: string; ratio: number; tone: "lowest" | "base" | "other" };

export type ShareCard = {
  style: ShareStyle;
  kicker: string;
  headline: string;
  /** Big figure: the saving against the base region, or the lowest price when there is none. */
  figure: string;
  figureNote: string;
  bars: ShareBar[];
  /** Two-region card only. */
  pair: { name: string; amount: string; local: string; cheaper: boolean }[];
  saving: string | null;
  notes: string[];
};

export type ShareInput = {
  board: PlanBoard;
  /** The visitor's comparison region; absent when it has no comparable price. */
  base?: RankedPrice;
  currency: ShareCurrency;
  fxSource: string;
};

const value = (price: RankedPrice, currency: ShareCurrency) => (currency === "USD" ? price.usd : price.cny);
const per = (board: PlanBoard) => (board.plan.period === "year" ? " / 年" : " / 月");

/** Percent saved buying at `low` instead of `high`, both in CNY so every region uses the same rate source. */
export const savedPercent = (low: RankedPrice, high: RankedPrice) => Math.round((1 - low.cny / high.cny) * 100);

function notes(board: PlanBoard, shown: RankedPrice[], fxSource: string) {
  const lowest = board.lowest!;
  const lines = [`App Store 公开标价 · ${lowest.name}采集于 ${beijingTime(lowest.observed_at)}`];
  const taxed = shown.filter((p) => p.tax).map((p) => p.name);
  lines.push(
    `按 ${fxSource} 汇率折算，仅作比较${taxed.length ? `；${[...new Set(taxed)].join("、")}标价不含税` : ""}`,
  );
  return lines;
}

/** The styles a board can fill; the two-region card needs a base region that is not itself the cheapest. */
export function shareStyles(board: PlanBoard, base?: RankedPrice): ShareStyle[] {
  if (!board.lowest) return [];
  return base && base.code !== board.lowest.code && base.cny > board.lowest.cny
    ? ["lowest", "compare"]
    : ["lowest"];
}

export function shareCard(style: ShareStyle, { board, base, currency, fxSource }: ShareInput): ShareCard | null {
  const lowest = board.lowest;
  if (!lowest || !shareStyles(board, base).includes(style)) return null;
  const name = planName(board.plan);
  const pricier = base && base.code !== lowest.code && base.cny > lowest.cny ? base : undefined;
  if (style === "compare") {
    const b = pricier!;
    const diff = value(b, currency) - value(lowest, currency);
    const saving =
      board.plan.period === "month"
        ? `每月省 ${money(diff, currency)}，一年省 ${money(diff * 12, currency)}`
        : `一年省 ${money(diff, currency)}`;
    return {
      style,
      kicker: name,
      headline: `${b.name} vs ${lowest.name}`,
      figure: `-${savedPercent(lowest, b)}%`,
      figureNote: `${lowest.name}比${b.name}便宜`,
      bars: [],
      pair: [
        {
          name: b.name,
          amount: money(value(b, currency), currency),
          local: b.display_price + per(board),
          cheaper: false,
        },
        {
          name: lowest.name,
          amount: money(value(lowest, currency), currency),
          local: lowest.display_price + per(board),
          cheaper: true,
        },
      ],
      saving,
      notes: notes(board, [b, lowest], fxSource),
    };
  }
  // Cheapest four, the visitor's region and the most expensive, each listed once in price order.
  const picked = new Map<string, RankedPrice>();
  for (const p of board.prices.slice(0, 4)) picked.set(p.code, p);
  if (base) picked.set(base.code, base);
  if (board.highest) picked.set(board.highest.code, board.highest);
  const shown = [...picked.values()].sort((a, b) => a.cny - b.cny);
  const top = Math.max(...shown.map((p) => p.cny));
  return {
    style,
    kicker: `${name} · 全球最低价`,
    headline: lowest.name,
    figure: pricier ? `-${savedPercent(lowest, pricier)}%` : money(value(lowest, currency), currency),
    figureNote: pricier
      ? `${money(value(lowest, currency), currency)}${per(board)} · 对比${pricier.name} ${money(value(pricier, currency), currency)}`
      : `${lowest.display_price}${per(board)} · 共比较 ${board.prices.length} 个地区`,
    bars: shown.map((p) => ({
      name: p.name,
      amount: money(value(p, currency), currency),
      ratio: top ? p.cny / top : 0,
      tone: p.code === lowest.code ? "lowest" : p.code === base?.code ? "base" : "other",
    })),
    pair: [],
    saving: null,
    notes: notes(board, shown, fxSource),
  };
}

/** Days covered by the weekly change card. */
export const WEEKLY_DAYS = 7;
const WEEKLY_ROWS = 6;

export type WeeklyRow = { plan: string; region: string; change: string; tone: "down" | "up" };
export type WeeklyCard = {
  style: "weekly";
  kicker: string;
  headline: string;
  summary: string;
  rows: WeeklyRow[];
  /** Changes beyond the listed rows. */
  more: number;
  notes: string[];
};

const day = (ms: number) => {
  const d = new Date(ms + 8 * 3_600_000);
  return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`;
};

/**
 * Recorded changes of the last WEEKLY_DAYS days, largest first; null when there
 * were none, so an empty week is never shared as a card.
 */
export function weeklyCard(changes: FeedChange[], now: number): WeeklyCard | null {
  const start = now - WEEKLY_DAYS * 86_400_000;
  const recent = changes.filter((c) => {
    const at = Date.parse(c.at);
    return at > start && at <= now && c.pct !== 0;
  });
  if (!recent.length) return null;
  const down = recent.filter((c) => c.pct < 0).length;
  const rows = [...recent]
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct) || Date.parse(b.at) - Date.parse(a.at))
    .slice(0, WEEKLY_ROWS)
    .map((c) => ({
      plan: planName(c.plan),
      region: c.name,
      change: `${c.pct < 0 ? "↓" : "↑"} ${Math.abs(c.pct)}%`,
      tone: c.pct < 0 ? ("down" as const) : ("up" as const),
    }));
  return {
    style: "weekly",
    kicker: `${day(start)} – ${day(now)}`,
    headline: `${recent.length} 次价格变动`,
    summary: [down && `降价 ${down} 次`, recent.length - down && `涨价 ${recent.length - down} 次`]
      .filter(Boolean)
      .join(" · "),
    rows,
    more: recent.length - rows.length,
    notes: ["App Store 公开标价 · 涨跌按本币标价计算，不受汇率影响", `统计近 ${WEEKLY_DAYS} 天采集到的调价记录`],
  };
}
