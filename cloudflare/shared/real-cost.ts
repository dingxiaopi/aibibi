/**
 * What another region costs once the reader's own extra costs are added, and
 * when a yearly plan pays off. The extra percentage (gift card premium, bank
 * spread) is always the reader's input: the site knows no such figure and
 * suggests none. Pure functions shared by the browser and tests.
 */
import type { PlanBoard, PlanRef, RankedPrice } from "./app-prices";

type Amount = { cny: number; usd: number };
type Side = Pick<RankedPrice, "code" | "cny" | "usd" | "price">;

/** Above this the input is a typing mistake rather than a premium. */
export const MAX_EXTRA = 200;

const cents = (value: number) => Math.round(value * 100) / 100;

/** A percentage typed by the reader; an empty field is 0, anything unreadable or out of range is null. */
export function parseExtra(text: string): number | null {
  const value = text.trim().replace(/[%％]$/, "").trim().replace(",", ".");
  if (!value) return 0;
  if (!/^\d{1,3}(?:\.\d{0,2})?$/.test(value)) return null;
  const n = Number(value);
  return n <= MAX_EXTRA ? n : null;
}

export type RealCost = {
  /** The list price plus the extra cost, for one billing period. */
  paid: Amount;
  /** Saved against the comparison region; negative when it costs more. */
  net: Amount;
  /** The same over a year: twelve months, or one yearly payment. */
  year: Amount;
  /** Local currency needed for a year at list price. */
  local_year: number;
};

/** Buying at `target` with `extra` percent on top, instead of at `base`'s list price. */
export function realCost(base: Side, target: Side, period: PlanRef["period"], extra: number): RealCost {
  const times = period === "month" ? 12 : 1;
  const factor = 1 + extra / 100;
  const paid = { cny: target.cny * factor, usd: target.usd * factor };
  const net = { cny: base.cny - paid.cny, usd: base.usd - paid.usd };
  return {
    paid: { cny: cents(paid.cny), usd: cents(paid.usd) },
    net: { cny: cents(net.cny), usd: cents(net.usd) },
    year: { cny: cents(net.cny * times), usd: cents(net.usd * times) },
    local_year: cents(target.price * times),
  };
}

export type YearlyPayback = {
  region: Pick<RankedPrice, "code" | "name">;
  year: RankedPrice;
  month: RankedPrice;
  /** The yearly price in months of the monthly plan, one decimal. */
  months: number;
  /** Months of use from which the yearly plan is cheaper; null when twelve months are not enough. */
  from: number | null;
};

/**
 * A yearly plan against its monthly one in one region, on local list prices, so
 * exchange rates play no part. `board` may be either of the two. Null without
 * a comparable price for both.
 */
export function yearlyPayback(boards: PlanBoard[], board: PlanBoard, code: string): YearlyPayback | null {
  const yearly = board.monthly ? board : boards.find((b) => b.monthly?.id === board.plan.id);
  const monthly = yearly && boards.find((b) => b.plan.id === yearly.monthly!.id);
  const year = yearly?.prices.find((p) => p.code === code);
  const month = monthly?.prices.find((p) => p.code === code);
  if (!year || !month || year.currency !== month.currency || !(month.price > 0)) return null;
  const ratio = year.price / month.price;
  // Decimal prices divide inexactly; ten months must not become 9.999….
  const from = Math.floor(ratio + 1e-9) + 1;
  return {
    region: { code: year.code, name: year.name },
    year,
    month,
    months: Math.round(ratio * 10) / 10,
    from: from <= 12 ? from : null,
  };
}
