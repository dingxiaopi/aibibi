/**
 * English names for the data shown on /en/ pages. The snapshot, the API and
 * config/app-store.json keep their Chinese names; English pages translate them
 * here by region code, tier id and plan label. tests/i18n.test.ts checks that
 * every configured region and tier has an English name, so adding a region
 * means adding its name here too.
 *
 * App and plan names are product names and stay as they are; only the Chinese
 * billing suffix ("年付") of a plan label is translated.
 */
import type { Lang } from "./i18n";
import { healthReasonEn } from "./data-health";

export const REGION_NAMES_EN: Record<string, string> = {
  us: "United States",
  ca: "Canada",
  mx: "Mexico",
  br: "Brazil",
  ar: "Argentina",
  cl: "Chile",
  co: "Colombia",
  pe: "Peru",
  gb: "United Kingdom",
  de: "Germany",
  fr: "France",
  it: "Italy",
  es: "Spain",
  nl: "Netherlands",
  ch: "Switzerland",
  se: "Sweden",
  pl: "Poland",
  tr: "Turkey",
  ua: "Ukraine",
  kz: "Kazakhstan",
  cn: "China mainland",
  hk: "Hong Kong",
  tw: "Taiwan",
  jp: "Japan",
  kr: "South Korea",
  sg: "Singapore",
  my: "Malaysia",
  th: "Thailand",
  vn: "Vietnam",
  id: "Indonesia",
  ph: "Philippines",
  in: "India",
  pk: "Pakistan",
  sa: "Saudi Arabia",
  ae: "United Arab Emirates",
  il: "Israel",
  eg: "Egypt",
  ng: "Nigeria",
  za: "South Africa",
  au: "Australia",
  nz: "New Zealand",
};

/** Names too long for a map tile. */
export const REGION_SHORT_EN: Record<string, string> = {
  us: "US",
  gb: "UK",
  ae: "UAE",
  sa: "Saudi",
  kz: "Kazakh.",
  cn: "China",
  kr: "Korea",
  nl: "Netherl.",
  ch: "Switzerl.",
  za: "S. Africa",
  nz: "N. Zealand",
  ph: "Philipp.",
  id: "Indonesia",
};

/** The tax notes of config/app-store.json, by region. */
export const TAX_NOTES_EN: Record<string, string> = {
  us: "sales tax is added at checkout; rates are set by states and localities, and some states do not tax digital subscriptions",
  ca: "GST/HST is added at checkout, plus PST or QST in some provinces: 5% in total (Alberta and the three territories) up to 15% (New Brunswick, Newfoundland and Labrador, Prince Edward Island)",
};

/** The tiers of config/plan-tiers.json, by id. */
export const TIERS_EN: Record<string, { name: string; summary: string }> = {
  entry: {
    name: "Entry",
    summary: "Lighter subscriptions below the standard tier, such as ChatGPT Go, Google AI Plus and SuperGrok Lite",
  },
  main: {
    name: "Standard",
    summary: "The subscription most people buy from each app, such as ChatGPT Plus, Claude Pro and Google AI Pro",
  },
  top: { name: "Top", summary: "High-usage Pro, Max, Ultra and Heavy subscriptions" },
};

/** "ChatGPT Plus 年付" → "ChatGPT Plus yearly"; other labels are product names and stay. */
export const planLabelEn = (label: string) => label.replace(/\s*年付$/, " yearly");

/** The collector's description of its source (collector/official_prices.py `SOURCE`). */
const SOURCES_EN: Record<string, string> = {
  "App Store 公开商品页的应用内购买价格": "In-app purchase prices on public App Store product pages",
};


const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function walk(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(walk);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = walk(item);
  // Regions (snapshot regions, region refs, ranked prices, changes, health rows).
  if (typeof out.code === "string" && typeof out.name === "string" && REGION_NAMES_EN[out.code]) {
    out.name = REGION_NAMES_EN[out.code];
    if (isRecord(out.tax) && typeof out.tax.note === "string" && TAX_NOTES_EN[out.code])
      out.tax = { ...out.tax, note: TAX_NOTES_EN[out.code] };
  }
  // Plans (snapshot plans and plan refs).
  if (typeof out.label === "string" && (out.period === "month" || out.period === "year"))
    out.label = planLabelEn(out.label);
  // Tiers.
  if (typeof out.id === "string" && typeof out.summary === "string" && typeof out.name === "string" && TIERS_EN[out.id])
    Object.assign(out, TIERS_EN[out.id]);
  // The snapshot's source description.
  if (typeof out.source === "string" && SOURCES_EN[out.source]) out.source = SOURCES_EN[out.source];
  // Data-health issues carry a fixed reason text.
  if (typeof out.reason === "string" && typeof out.kind === "string") out.reason = healthReasonEn(out.reason);
  return out;
}

/**
 * A snapshot or API response with English region names, tax notes, tier names
 * and plan labels. Prices, codes, times and order are untouched. The same
 * function runs on the server (English pages) and in the browser (API reads on
 * English pages), so both show the same words.
 */
export function localize<T>(value: T, lang: Lang): T {
  return lang === "en" ? (walk(value) as T) : value;
}
