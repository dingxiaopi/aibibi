/**
 * Share images (Open Graph) of plan, app and tier pages.
 *
 * Pure: returns the text each image shows, which the Worker draws (src/og/) and
 * tests check. Every figure comes from compared prices of the snapshot, exactly
 * as on the page; nothing is estimated, and a plan without a comparable price
 * says so instead of showing a number.
 *
 * The image address carries a version derived from this text, so it changes
 * whenever a pushed snapshot (or a price ageing out of the comparison) changes
 * what the image shows, and an image can be cached for as long as it exists.
 */
import glyphs from "./og-glyphs.json";
import { appDetail, type PlanBoard, type RankedPrice, type Snapshot } from "./app-prices";
import { beijingTime, dollars, planName, selectedBoard, yuan } from "./app-store-meta";
import { hasPeriod, tierResponse, type Period } from "./plan-tiers";
import { SITE_NAME, SITE_URL } from "./site";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** Bump when the drawing changes, so shared links pick up the new image. */
export const OG_DESIGN = 1;
export const OG_FILE = "og.png";
const TIER_ROWS = 9;

export type OgTone = "cheaper" | "pricier" | "neutral";
export type OgVersus = { text: string; tone: OgTone };
export type OgSite = { name: string; host: string };

export type OgPlanCard = {
  kind: "plan";
  kicker: string;
  title: string;
  /** Cheapest comparable region; null when the plan has no comparable price. */
  lowest: {
    region: string;
    /** App Store list price in the local currency. */
    price: string;
    per: string;
    converted: string;
    tax: string | null;
  } | null;
  versus: OgVersus | null;
  /** The US price the comparison uses; null when the US is the cheapest or has no price. */
  us: string | null;
  observed: string | null;
  footnote: string;
};

export type OgTierRow = {
  plan: string;
  region: string | null;
  price: string | null;
  converted: string | null;
  versus: OgVersus | null;
};
export type OgTierCard = {
  kind: "tier";
  kicker: string;
  title: string;
  rows: OgTierRow[];
  /** Plans beyond the listed rows. */
  more: number;
  observed: string | null;
  footnote: string;
};

export type OgCard = (OgPlanCard | OgTierCard) & { site: OgSite; alt: string };

const COVERED = new Set(glyphs.chars);
/** Whether the bundled card fonts can draw every character of `text`. */
export const drawable = (text: string) => [...text].every((c) => COVERED.has(c));

function site(): OgSite {
  const host = new URL(SITE_URL).host;
  return { name: drawable(SITE_NAME) ? SITE_NAME : host, host };
}

/** The App Store's own price text, or the currency code and amount when the fonts lack a symbol. */
export function localPrice(p: RankedPrice) {
  if (drawable(p.display_price))
    // A bare "$" (Canada, Taiwan, Mexico, ...) would read as US dollars on an image without context.
    return p.currency !== "USD" && /(^|[^A-Za-z])\$/.test(p.display_price)
      ? `${p.display_price} ${p.currency}`
      : p.display_price;
  const amount = Number.isInteger(p.price)
    ? p.price.toLocaleString("en-US")
    : p.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${p.currency} ${amount}`;
}

const per = (period: Period) => (period === "year" ? "/ 年" : "/ 月");

/** The cheapest region against the US price of the same plan (percent from the board, never recomputed). */
export function versusUs(lowest: RankedPrice): OgVersus {
  if (lowest.code === "us") return { text: "美区就是最低价", tone: "neutral" };
  const v = lowest.vs_us;
  if (v === null) return { text: "美区暂无可比价格", tone: "neutral" };
  if (v < 0) return { text: `比美区便宜 ${-v}%`, tone: "cheaper" };
  if (v > 0) return { text: `比美区贵 ${v}%`, tone: "pricier" };
  return { text: "与美区同价", tone: "neutral" };
}

const observed = (at: string) => `采集于 ${beijingTime(at)}`;

function observedRange(times: string[]) {
  if (!times.length) return null;
  const sorted = [...times].sort((a, b) => Date.parse(a) - Date.parse(b));
  const first = beijingTime(sorted[0]);
  const last = beijingTime(sorted[sorted.length - 1]);
  return first === last ? `采集于 ${first}` : `采集于 ${first.replace(" (UTC+8)", "")} 至 ${last}`;
}

function planCard(board: PlanBoard, kicker: string, fxSource: string): OgCard {
  const { lowest, us } = board;
  const title = planName(board.plan);
  const footnote = `App Store 公开标价 · 按 ${fxSource} 汇率折算，仅作比较`;
  if (!lowest)
    return {
      kind: "plan",
      kicker,
      title,
      lowest: null,
      versus: null,
      us: null,
      observed: null,
      footnote,
      site: site(),
      alt: `${title}：暂无可比较的 App Store 价格`,
    };
  const versus = versusUs(lowest);
  const card: OgCard = {
    kind: "plan",
    kicker,
    title,
    lowest: {
      region: lowest.name,
      price: localPrice(lowest),
      per: per(board.plan.period),
      converted: `约 ${yuan(lowest.cny)} · ${dollars(lowest.usd)}`,
      tax: lowest.tax ? "标价不含税，结账另加税" : null,
    },
    versus,
    us:
      us && us.code !== lowest.code
        ? `美区 ${localPrice(us)} ${per(board.plan.period)} · 约 ${yuan(us.cny)}${us.tax ? "（不含税）" : ""}`
        : null,
    observed:
      us && us.code !== lowest.code && beijingTime(us.observed_at) !== beijingTime(lowest.observed_at)
        ? `最低价${observed(lowest.observed_at)} · 美区${observed(us.observed_at)}`
        : observed(lowest.observed_at),
    footnote: `${footnote} · 共比较 ${board.prices.length} 个地区`,
    site: site(),
    alt: "",
  };
  card.alt = `${title}：最低价地区${lowest.name}，${card.lowest!.price}，${versus.text}；${card.observed}`;
  return card;
}

function tierCard(data: Snapshot, id: string, now: number): OgCard | null {
  const res = tierResponse(data, id, now);
  if (!res) return null;
  const period: Period = hasPeriod(res, "month") ? "month" : "year";
  const boards = res.apps.flatMap(({ plans }) => plans.filter((b) => b.plan.period === period));
  const ordered = boards
    .map((board, index) => ({ board, index }))
    .sort(
      (a, b) =>
        Number(!a.board.lowest) - Number(!b.board.lowest) ||
        (a.board.lowest && b.board.lowest ? a.board.lowest.cny - b.board.lowest.cny : 0) ||
        a.index - b.index,
    )
    .map(({ board }) => board);
  const rows: OgTierRow[] = ordered.slice(0, TIER_ROWS).map(({ plan, lowest }) => ({
    plan: plan.label,
    region: lowest?.name ?? null,
    price: lowest ? `${localPrice(lowest)} ${per(plan.period)}` : null,
    converted: lowest ? `约 ${yuan(lowest.cny)}` : null,
    versus: lowest ? versusUs(lowest) : null,
  }));
  const name = `${res.tier.name}档${period === "year" ? "年付" : "月付"}`;
  const shown = ordered.slice(0, TIER_ROWS).flatMap((b) => (b.lowest ? [b.lowest] : []));
  const times = shown.map((p) => p.observed_at);
  const untaxed = [...new Set(shown.filter((p) => p.tax).map((p) => p.name))];
  const cheapest = ordered[0]?.lowest ? `${ordered[0].plan.label}在${ordered[0].lowest.name}最便宜` : "暂无可比较的 App Store 价格";
  return {
    kind: "tier",
    kicker: "同档横向对比 · App Store 各地区价格",
    title: `${name} · 各家最便宜的地区`,
    rows,
    more: Math.max(0, ordered.length - TIER_ROWS),
    observed: observedRange(times),
    footnote: `App Store 公开标价 · 按 ${res.fx.source} 汇率折算，仅作比较${untaxed.length ? ` · ${untaxed.join("、")}标价不含税` : ""}`,
    site: site(),
    alt: `${name}各家套餐最便宜的地区：${cheapest}`,
  };
}

const SEGMENT = "[a-z0-9-]{1,40}";
const IMAGE = new RegExp(`^(/(?:apps/${SEGMENT}(?:/${SEGMENT})?|tiers/${SEGMENT}))/${OG_FILE.replace(".", "\\.")}$`);

/** The page an image address belongs to, or null when it is not a share image. */
export const ogPage = (imagePath: string) => IMAGE.exec(imagePath)?.[1] ?? null;

/** The share image of a page: plan pages, app pages (featured plan) and tier pages. */
export function ogCard(data: Snapshot, pagePath: string, now: number): OgCard | null {
  const parts = pagePath.split("/").filter(Boolean);
  if (parts[0] === "tiers" && parts.length === 2) return tierCard(data, parts[1], now);
  if (parts[0] !== "apps" || parts.length < 2 || parts.length > 3) return null;
  const detail = appDetail(data, parts[1], now);
  if (!detail) return null;
  const board = selectedBoard(detail, parts[2]);
  if (!board) return null;
  return planCard(board, `${detail.app.name} · App Store 各地区价格`, detail.fx.source);
}

/** 53-bit string hash (cyrb53), as hex; only needs to change when the card does. */
function hash(text: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

export const ogVersion = (card: OgCard) => hash(`${OG_DESIGN}:${JSON.stringify(card)}`);

/** Root-relative address of a page's share image, versioned by what it shows. */
export const ogImagePath = (pagePath: string, card: OgCard) =>
  `${pagePath.replace(/\/$/, "")}/${OG_FILE}?v=${ogVersion(card)}`;
