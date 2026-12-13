/**
 * Whether a region's App Store list price includes tax.
 *
 * Apple shows tax-inclusive prices in every storefront except the United States
 * and Canada, where sales tax is added at checkout
 * (https://developer.apple.com/help/glossary/price). Exceptions are registered
 * on the region in config/app-store.json, with their published rate range and
 * source. A range is only given where the source states it; without one the
 * page says tax is added, and no amount is estimated.
 */
import config from "../../config/app-store.json";

export type RegionTax = {
  included: false;
  /** Lowest and highest combined rate as fractions (0.05 = 5%); both or neither. */
  min?: number;
  max?: number;
  note: string;
  source: string;
};

export const APPLE_TAX_SOURCE = "https://developer.apple.com/help/glossary/price";

const valid = (tax: unknown): tax is RegionTax => {
  if (!tax || typeof tax !== "object") return false;
  const t = tax as Record<string, unknown>;
  const range =
    (t.min === undefined && t.max === undefined) ||
    (typeof t.min === "number" && typeof t.max === "number" && 0 <= t.min && t.min <= t.max && t.max < 1);
  return t.included === false && range && typeof t.note === "string" && typeof t.source === "string" && /^https:\/\//.test(t.source);
};

const TAX = new Map<string, RegionTax>();
for (const region of config.regions as { code: string; tax?: unknown }[])
  if (region.tax !== undefined) {
    if (!valid(region.tax)) throw new Error(`Invalid tax for region ${region.code}`);
    TAX.set(region.code, region.tax);
  }

/** The tax rule of a region whose list price excludes tax; null when the price includes it. */
export const regionTax = (code: string): RegionTax | null => TAX.get(code) ?? null;

/** Estimated checkout amount range for a tax-exclusive price; null without a published range. */
export function withTax(amount: number, tax: RegionTax | null): [number, number] | null {
  if (!tax || tax.min === undefined || tax.max === undefined) return null;
  const round = (value: number) => Math.round(value * 100) / 100;
  return [round(amount * (1 + tax.min)), round(amount * (1 + tax.max))];
}

/** Every tax-exclusive region code, in config order. */
export const TAX_EXCLUDED = [...TAX.keys()];
