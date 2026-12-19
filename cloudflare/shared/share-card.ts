/**
 * Text of the shareable price cards on a plan page.
 *
 * Pure: the browser draws whatever this returns, and tests check it. Every number
 * comes from compared prices on the board; a card that would need a missing price
 * is not offered (null) instead of being filled in.
 */
import type { PlanBoard, RankedPrice } from "./app-prices";
import { money, planName } from "./app-store-meta";
import { formatTime, listJoin, type Dict, type Lang } from "./i18n";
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
  lang?: Lang;
};

const zh = {
  per: (year: boolean): string => (year ? " / 年" : " / 月"),
  source: (region: string, at: string) => `App Store 公开标价 · ${region}采集于 ${at}`,
  fx: (source: string, taxed: string[]) => `按 ${source} 汇率折算，仅作比较${taxed.length ? `；${taxed.join("、")}标价不含税` : ""}`,
  savingMonth: (month: string, year: string) => `每月省 ${month}，一年省 ${year}`,
  savingYear: (year: string) => `一年省 ${year}`,
  cheaper: (low: string, high: string) => `${low}比${high}便宜`,
  lowestKicker: (plan: string) => `${plan} · 全球最低价`,
  against: (amount: string, region: string, other: string) => `${amount} · 对比${region} ${other}`,
  compared: (price: string, n: number) => `${price} · 共比较 ${n} 个地区`,
  day: (d: Date) => `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日`,
  changes: (n: number) => `${n} 次价格变动`,
  down: (n: number) => `降价 ${n} 次`,
  up: (n: number) => `涨价 ${n} 次`,
  weeklyNotes: (days: number) => ["App Store 公开标价 · 涨跌按本币标价计算，不受汇率影响", `统计近 ${days} 天采集到的调价记录`],
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const en: typeof zh = {
  per: (year: boolean) => (year ? " / year" : " / month"),
  source: (region: string, at: string) => `App Store list price · ${region} collected ${at}`,
  fx: (source: string, taxed: string[]) =>
    `Converted at ${source} rates, for comparison only${taxed.length ? `; ${listJoin(taxed, "en")} list prices exclude tax` : ""}`,
  savingMonth: (month: string, year: string) => `Save ${month} a month, ${year} a year`,
  savingYear: (year: string) => `Save ${year} a year`,
  cheaper: (low: string, high: string) => `${low} is cheaper than ${high}`,
  lowestKicker: (plan: string) => `${plan} · lowest worldwide`,
  against: (amount: string, region: string, other: string) => `${amount} · vs ${region} ${other}`,
  compared: (price: string, n: number) => `${price} · ${n} regions compared`,
  day: (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`,
  changes: (n: number) => `${n} price ${n === 1 ? "change" : "changes"}`,
  down: (n: number) => `${n} down`,
  up: (n: number) => `${n} up`,
  weeklyNotes: (days: number) => [
    "App Store list prices · changes measured on local prices, unaffected by exchange rates",
    `Price changes collected in the last ${days} days`,
  ],
};
/** Words on the share images, by language. */
export const SHARE_TEXT: Dict<typeof zh> = { zh, en };

const value = (price: RankedPrice, currency: ShareCurrency) => (currency === "USD" ? price.usd : price.cny);
const per = (board: PlanBoard, lang: Lang) => SHARE_TEXT[lang].per(board.plan.period === "year");

/** Percent saved buying at `low` instead of `high`, both in CNY so every region uses the same rate source. */
export const savedPercent = (low: RankedPrice, high: RankedPrice) => Math.round((1 - low.cny / high.cny) * 100);

function notes(board: PlanBoard, shown: RankedPrice[], fxSource: string, lang: Lang) {
  const t = SHARE_TEXT[lang];
  const lowest = board.lowest!;
  const lines = [t.source(lowest.name, formatTime(lowest.observed_at, lang))];
  const taxed = shown.filter((p) => p.tax).map((p) => p.name);
  lines.push(t.fx(fxSource, [...new Set(taxed)]));
  return lines;
}

/** The styles a board can fill; the two-region card needs a base region that is not itself the cheapest. */
export function shareStyles(board: PlanBoard, base?: RankedPrice): ShareStyle[] {
  if (!board.lowest) return [];
  return base && base.code !== board.lowest.code && base.cny > board.lowest.cny
    ? ["lowest", "compare"]
    : ["lowest"];
}

export function shareCard(style: ShareStyle, { board, base, currency, fxSource, lang = "zh" }: ShareInput): ShareCard | null {
  const t = SHARE_TEXT[lang];
  const lowest = board.lowest;
  if (!lowest || !shareStyles(board, base).includes(style)) return null;
  const name = planName(board.plan, lang);
  const pricier = base && base.code !== lowest.code && base.cny > lowest.cny ? base : undefined;
  if (style === "compare") {
    const b = pricier!;
    const diff = value(b, currency) - value(lowest, currency);
    const saving =
      board.plan.period === "month"
        ? t.savingMonth(money(diff, currency), money(diff * 12, currency))
        : t.savingYear(money(diff, currency));
    return {
      style,
      kicker: name,
      headline: `${b.name} vs ${lowest.name}`,
      figure: `-${savedPercent(lowest, b)}%`,
      figureNote: t.cheaper(lowest.name, b.name),
      bars: [],
      pair: [
        {
          name: b.name,
          amount: money(value(b, currency), currency),
          local: b.display_price + per(board, lang),
          cheaper: false,
        },
        {
          name: lowest.name,
          amount: money(value(lowest, currency), currency),
          local: lowest.display_price + per(board, lang),
          cheaper: true,
        },
      ],
      saving,
      notes: notes(board, [b, lowest], fxSource, lang),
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
    kicker: t.lowestKicker(name),
    headline: lowest.name,
    figure: pricier ? `-${savedPercent(lowest, pricier)}%` : money(value(lowest, currency), currency),
    figureNote: pricier
      ? t.against(`${money(value(lowest, currency), currency)}${per(board, lang)}`, pricier.name, money(value(pricier, currency), currency))
      : t.compared(`${lowest.display_price}${per(board, lang)}`, board.prices.length),
    bars: shown.map((p) => ({
      name: p.name,
      amount: money(value(p, currency), currency),
      ratio: top ? p.cny / top : 0,
      tone: p.code === lowest.code ? "lowest" : p.code === base?.code ? "base" : "other",
    })),
    pair: [],
    saving: null,
    notes: notes(board, shown, fxSource, lang),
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

/** A calendar day: China Standard Time in Chinese, UTC in English (as observation times are shown). */
const day = (ms: number, lang: Lang) => SHARE_TEXT[lang].day(new Date(ms + (lang === "en" ? 0 : 8 * 3_600_000)));

/**
 * Recorded changes of the last WEEKLY_DAYS days, largest first; null when there
 * were none, so an empty week is never shared as a card.
 */
export function weeklyCard(changes: FeedChange[], now: number, lang: Lang = "zh"): WeeklyCard | null {
  const t = SHARE_TEXT[lang];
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
      plan: planName(c.plan, lang),
      region: c.name,
      change: `${c.pct < 0 ? "↓" : "↑"} ${Math.abs(c.pct)}%`,
      tone: c.pct < 0 ? ("down" as const) : ("up" as const),
    }));
  return {
    style: "weekly",
    kicker: `${day(start, lang)} – ${day(now, lang)}`,
    headline: t.changes(recent.length),
    summary: [down && t.down(down), recent.length - down && t.up(recent.length - down)]
      .filter(Boolean)
      .join(" · "),
    rows,
    more: recent.length - rows.length,
    notes: t.weeklyNotes(WEEKLY_DAYS),
  };
}
