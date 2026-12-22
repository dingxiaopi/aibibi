/**
 * Region price map: how one plan's price in each region compares with the US
 * price of the same plan. Built on the ordinary plan board (`planBoard`), so the
 * comparability rules, exchange rates and observation times are the rankings'
 * own; regions without a comparable price keep their reason and are never
 * coloured as if they had one.
 */
import type { AppDetailResponse, AppsResponse, Excluded, PlanBoard, RankedPrice } from "./app-prices";
import { planName, selectedBoard, signedPercent, type PageMeta } from "./app-store-meta";
import { SITE_NAME, SITE_NAME_EN } from "./site";
import type { Dict, Lang } from "./i18n";

export const MAP_PATH = "/map";
export const mapPath = (app?: string, plan?: string) =>
  app ? `${MAP_PATH}/${app}${plan ? `/${plan}` : ""}` : MAP_PATH;

/** Price bands against the US price (`vs_us`, whole percent), cheapest first. */
export const MAP_BANDS = [
  { id: "b0", label: "便宜 50% 以上", max: -50 },
  { id: "b1", label: "便宜 25%–50%", max: -25 },
  { id: "b2", label: "便宜 5%–25%", max: -5 },
  { id: "b3", label: "相差 5% 以内", max: 4 },
  { id: "b4", label: "贵 5%–25%", max: 24 },
  { id: "b5", label: "贵 25% 以上", max: Infinity },
] as const;
export type MapBand = (typeof MAP_BANDS)[number]["id"];
export const BAND_LABELS: Dict<Record<MapBand, string>> = {
  zh: Object.fromEntries(MAP_BANDS.map((b) => [b.id, b.label])) as Record<MapBand, string>,
  en: {
    b0: "50%+ cheaper",
    b1: "25%–50% cheaper",
    b2: "5%–25% cheaper",
    b3: "within 5%",
    b4: "5%–25% pricier",
    b5: "25%+ pricier",
  },
};

/** The band of a percent difference from the US price. */
export function bandOf(vsUs: number): MapBand {
  return (MAP_BANDS.find((b) => vsUs <= b.max) ?? MAP_BANDS[MAP_BANDS.length - 1]).id;
}

/** One registered region on the map. */
export type MapCell =
  | { code: string; kind: "priced"; price: RankedPrice; band: MapBand | null }
  | { code: string; kind: "unavailable" | "none"; excluded: Excluded };

/**
 * Every registered region of one plan board. A region is coloured only when it
 * has a comparable price and the US has one too; App Store "not offered" and
 * every other missing price are kept apart.
 */
export function mapCells(board: PlanBoard): MapCell[] {
  const baseline = board.us !== null;
  return [
    ...board.prices.map((price) => ({
      code: price.code,
      kind: "priced" as const,
      price,
      band: baseline && price.vs_us !== null ? bandOf(price.vs_us) : null,
    })),
    ...board.excluded.map((excluded) => ({
      code: excluded.code,
      kind: excluded.reason === "unavailable" ? ("unavailable" as const) : ("none" as const),
      excluded,
    })),
  ];
}

/** "比美区便宜 37%", "比美区贵 12%", "与美区相同"; the US itself is the baseline. */
export function vsUsText(price: RankedPrice, lang: Lang = "zh") {
  if (lang === "en") {
    if (price.code === "us") return "baseline";
    if (price.vs_us === null) return "no comparable US price";
    if (price.vs_us < 0) return `${-price.vs_us}% cheaper than the US`;
    if (price.vs_us > 0) return `${price.vs_us}% pricier than the US`;
    return "same as the US";
  }
  if (price.code === "us") return "对比基准";
  if (price.vs_us === null) return "美区暂无可比价格";
  if (price.vs_us < 0) return `比美区便宜 ${-price.vs_us}%`;
  if (price.vs_us > 0) return `比美区贵 ${price.vs_us}%`;
  return "与美区相同";
}

/** The app and plan a map URL shows: the first app and its featured plan by default. */
export function mapSelection(list: AppsResponse, appId?: string) {
  return appId ? (list.apps.find((a) => a.id === appId) ?? null) : (list.apps[0] ?? null);
}

export function mapMeta(detail: AppDetailResponse, planId?: string, lang: Lang = "zh"): PageMeta | null {
  const board = selectedBoard(detail, planId);
  if (!board) return null;
  const name = planName(board.plan, lang);
  const cheaper = board.prices.filter((p) => p.vs_us !== null && p.vs_us < 0).length;
  const lowest = board.lowest;
  if (lang === "en") {
    const parts = [`A price map of ${name} across App Store regions, coloured by the difference from the US price`];
    if (board.us && lowest && lowest.code !== "us" && lowest.vs_us !== null)
      parts.push(
        `${board.prices.length} regions have comparable prices, ${cheaper} of them cheaper than the US; the cheapest is ${lowest.name} (${signedPercent(lowest.vs_us)})`,
      );
    else if (!board.us) parts.push("there is no comparable US price, so the map is not coloured");
    parts.push("hover or tap a region for its local list price, conversions and collection time");
    return {
      title: `${name} price map by region · cheaper or pricier than the US · ${SITE_NAME_EN}`,
      description: parts.join("; ") + ".",
    };
  }
  const parts = [`${name} 在各地区 App Store 的价格地图，按相对美区价格着色`];
  if (board.us && lowest && lowest.code !== "us" && lowest.vs_us !== null)
    parts.push(
      `${board.prices.length} 个地区有可比价格，其中 ${cheaper} 个比美区便宜，最低是${lowest.name}（${signedPercent(lowest.vs_us)}）`,
    );
  else if (!board.us) parts.push("美区暂无可比价格，暂不着色");
  parts.push("悬停或点击地区查看本币原价、折算价和采集时间");
  return {
    title: `${name} 地区价格地图 · 相对美区贵还是便宜 · ${SITE_NAME}`,
    description: parts.join("；") + "。",
  };
}

export const mapIndexMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? {
        title: `AI subscription price map · App Store prices against the US by region · ${SITE_NAME_EN}`,
        description:
          "A tile map of AI subscription prices in each App Store region against the US: pick an app and a plan, see regions coloured by how much cheaper or pricier they are, and hover or tap for the local list price, conversions and collection time.",
      }
    : ({
  title: `AI 订阅地区价格地图 · 各地区 App Store 相对美区价格 · ${SITE_NAME}`,
  description:
    "用地区方块图查看 AI 订阅在各地区 App Store 相对美区的价格：选择 App 和套餐，按比美区便宜或贵多少着色，悬停或点击查看本币原价、折算价和采集时间。",
      });
