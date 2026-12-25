/**
 * Open data: CSV exports, the embeddable price table's options and the
 * developer page's catalogue of read-only endpoints.
 *
 * Pure functions over one snapshot, shared by the Worker and the browser, so
 * the exported rows follow exactly the comparability rules of the site: a
 * price is written only when it ranks; every other registered region keeps its
 * reason and, where one exists, its original observation time. Nothing is
 * estimated or filled in.
 */
import {
  findApp,
  findPlan,
  findRegion,
  planBoard,
  storeUrl,
  type ExcludedReason,
  type PlanBoard,
  type Snapshot,
  type SnapshotApp,
  type SnapshotPlan,
  type SnapshotPrice,
  type SnapshotRegion,
} from "./app-prices";
import { planName, type PageMeta } from "./app-store-meta";
import { regionTax } from "./region-tax";
import { SITE_NAME, SITE_NAME_EN } from "./site";
import type { Dict, Lang } from "./i18n";

const SEGMENT = "[a-z0-9-]{1,40}";

/* ------------------------------------------------------------------ CSV */

export const CSV_ALL = "/data/prices.csv";
export const CSV_PLAN = new RegExp(`^/data/apps/(${SEGMENT})/(${SEGMENT})\\.csv$`);
export const CSV_REGION = new RegExp(`^/data/regions/(${SEGMENT})\\.csv$`);
export const csvPlanPath = (app: string, plan: string) => `/data/apps/${app}/${plan}.csv`;
export const csvRegionPath = (code: string) => `/data/regions/${code}.csv`;
export const csvPath = (path: string) => path === CSV_ALL || CSV_PLAN.test(path) || CSV_REGION.test(path);

/** Column, meaning. The developer page lists the same table. */
export const CSV_COLUMNS: [string, string][] = [
  ["app_id", "应用 ID（与 /api/apps 相同）"],
  ["app_name", "应用名称"],
  ["plan_id", "套餐 ID"],
  ["plan_name", "套餐名称"],
  ["period", "计费周期：month 或 year"],
  ["region_code", "地区代码（App Store 店面，小写 ISO 3166）"],
  ["region_name", "地区名称"],
  ["status", "ok 表示参与排行；否则是不比较的原因：unavailable、missing、review、stale、failed、unchecked"],
  ["rank", "按人民币折算从低到高的排名（仅 ok）"],
  ["local_price", "本币原价（App Store 标价，仅 ok）"],
  ["currency", "本币代码（ISO 4217）"],
  ["display_price", "App Store 页面上显示的价格文字"],
  ["tax_included", "标价是否含税：yes 或 no（美国、加拿大为 no）"],
  ["cny", "按采集时汇率折算的人民币（仅 ok，仅供比较）"],
  ["usd", "按采集时汇率折算的美元（仅 ok，仅供比较）"],
  ["fx_per_usd", "汇率：1 美元兑本币"],
  ["cny_per_usd", "汇率：1 美元兑人民币"],
  ["fx_source", "汇率来源"],
  ["fx_updated_at", "汇率更新时间"],
  ["observed_at", "该价格的原观察时间（ISO 8601，UTC）；没有成功读取时为空"],
  ["source_url", "来源：该地区 App Store 商品页"],
  ["collected_at", "整份快照的采集时间"],
];

type CsvValue = string | number | null | undefined;

/** One field. Text that a spreadsheet would run as a formula is prefixed with an apostrophe. */
export function csvField(value: CsvValue) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== value ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvLine = (values: CsvValue[]) => values.map(csvField).join(",");

type Row = Record<(typeof CSV_COLUMNS)[number][0], CsvValue>;

const isStore = (row: { channel?: string }) => !row.channel || row.channel === "ios";

/** Every registered region of one plan: ranked prices first (cheapest first), then the rest in config order. */
function planRows(data: Snapshot, app: SnapshotApp, plan: SnapshotPlan, board: PlanBoard, only?: string): Row[] {
  const raw = new Map<string, SnapshotPrice>(
    data.prices.filter((p) => p.app === app.id && p.plan === plan.id && isStore(p)).map((p) => [p.region, p]),
  );
  const rates = data.fx.rates;
  const common = (region: SnapshotRegion) => {
    const source = raw.get(region.code);
    const currency = source?.currency || region.currency;
    return {
      app_id: app.id,
      app_name: app.name,
      plan_id: plan.id,
      plan_name: planName(plan),
      period: plan.period,
      region_code: region.code,
      region_name: region.name,
      currency,
      tax_included: regionTax(region.code) ? "no" : "yes",
      fx_per_usd: rates[currency] ?? null,
      cny_per_usd: rates.CNY ?? null,
      fx_source: data.fx.source,
      fx_updated_at: data.fx.updated_at,
      source_url: source?.source_url || storeUrl(app, region.code),
      collected_at: data.collected_at,
    };
  };
  const regions = new Map(data.regions.map((r) => [r.code, r]));
  const rows: Row[] = [];
  for (const p of board.prices) {
    if (only && p.code !== only) continue;
    rows.push({
      ...common(regions.get(p.code)!),
      status: "ok",
      rank: p.rank,
      local_price: p.price,
      display_price: p.display_price,
      cny: p.cny,
      usd: p.usd,
      observed_at: p.observed_at,
    });
  }
  for (const e of board.excluded) {
    if (only && e.code !== only) continue;
    rows.push({
      ...common(regions.get(e.code)!),
      status: e.reason satisfies ExcludedReason,
      rank: null,
      local_price: null,
      display_price: null,
      cny: null,
      usd: null,
      observed_at: e.observed_at,
    });
  }
  return rows;
}

function render(rows: Row[]) {
  const names = CSV_COLUMNS.map(([name]) => name);
  // The byte-order mark lets spreadsheet programs read the UTF-8 names correctly.
  return `\uFEFF${[csvLine(names), ...rows.map((row) => csvLine(names.map((n) => row[n])))].join("\r\n")}\r\n`;
}

export type CsvExport = { filename: string; body: string };

/**
 * All current prices, one plan or one region; null for an unknown plan or
 * region. Every registered app × plan × region appears once.
 */
export function csvExport(data: Snapshot, path: string, now: number): CsvExport | null {
  const day = data.collected_at.slice(0, 10).replace(/[^0-9-]/g, "");
  const boards = (only?: string) =>
    data.apps.flatMap((app) =>
      data.plans
        .filter((p) => p.app === app.id)
        .flatMap((plan) => planRows(data, app, plan, planBoard(data, app, plan, now), only)),
    );
  if (path === CSV_ALL) return { filename: `app-store-prices-${day}.csv`, body: render(boards()) };
  const plan = CSV_PLAN.exec(path);
  if (plan) {
    const app = findApp(data, plan[1]);
    const found = app && findPlan(data, app.id, plan[2]);
    if (!app || !found) return null;
    return {
      filename: `${app.id}-${found.id}-${day}.csv`,
      body: render(planRows(data, app, found, planBoard(data, app, found, now))),
    };
  }
  const region = CSV_REGION.exec(path);
  if (region && findRegion(data, region[1]))
    return { filename: `region-${region[1]}-${day}.csv`, body: render(boards(region[1])) };
  return null;
}

/* ---------------------------------------------------------------- embed */

export const EMBED = new RegExp(`^/embed/(${SEGMENT})(?:/(${SEGMENT}))?$`);
export const embedPath = (path: string) => EMBED.test(path);
export const EMBED_ROWS = [5, 10, 15, 20, 30, 50] as const;
export const EMBED_DEFAULTS = { rows: 10, currency: "cny", theme: "light" } as const;
export type EmbedOptions = {
  rows: number;
  currency: "cny" | "usd";
  theme: "light" | "dark" | "auto";
};
const CURRENCIES = ["cny", "usd"] as const;
const THEMES = ["light", "dark", "auto"] as const;

/** Read the widget's options; anything unknown or invalid falls back to the default. */
export function embedOptions(params: URLSearchParams): EmbedOptions {
  const rows = Number(params.get("rows"));
  const currency = params.get("currency");
  const theme = params.get("theme");
  return {
    rows: Number.isInteger(rows) && rows >= 1 && rows <= 50 ? rows : EMBED_DEFAULTS.rows,
    currency: CURRENCIES.find((c) => c === currency) ?? EMBED_DEFAULTS.currency,
    theme: THEMES.find((t) => t === theme) ?? EMBED_DEFAULTS.theme,
  };
}

/** The canonical query: only non-default options, in a fixed order, so caches share entries. */
export function embedQuery(options: EmbedOptions) {
  const params = new URLSearchParams();
  if (options.rows !== EMBED_DEFAULTS.rows) params.set("rows", String(options.rows));
  if (options.currency !== EMBED_DEFAULTS.currency) params.set("currency", options.currency);
  if (options.theme !== EMBED_DEFAULTS.theme) params.set("theme", options.theme);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const embedUrl = (origin: string, app: string, plan: string, options: EmbedOptions) =>
  `${origin}/embed/${app}/${plan}${embedQuery(options)}`;

/** Pixel height that shows the requested rows without an inner scroll bar. */
export const embedHeight = (rows: number) => 132 + rows * 37;

const attr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The snippet a site pastes to show the table. */
export function embedCode(
  origin: string,
  app: { id: string; name: string },
  plan: { id: string; label: string; period: "month" | "year" },
  options: EmbedOptions,
  shown = options.rows,
) {
  const title = `${planName(plan)} · App Store 各地区价格 · ${SITE_NAME}`;
  return `<iframe src="${attr(embedUrl(origin, app.id, plan.id, options))}" title="${attr(title)}" width="100%" height="${embedHeight(shown)}" style="border:0;max-width:720px" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
}

/* ----------------------------------------------------------- developers */

export const DEVELOPERS_PATH = "/developers";

export const developersMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? {
        title: `Open data · API, CSV downloads and embeddable price tables · ${SITE_NAME_EN}`,
        description: `${SITE_NAME_EN}'s App Store subscription prices as open data: read-only JSON endpoints, CSV downloads and an embeddable price table, with field descriptions, caching and terms of use.`,
      }
    : {
        title: `开放数据 · API、CSV 下载与嵌入价格表 · ${SITE_NAME}`,
        description: `${SITE_NAME} 的 App Store 订阅价格开放数据：只读 JSON 接口、CSV 下载和可嵌入的价格表，附字段说明、缓存方式与使用条款。`,
      };

export type Endpoint = { path: string; summary: string };

/** Every public read-only endpoint. Writing is limited to the collector and is not listed. */
export const ENDPOINTS: Endpoint[] = [
  { path: "/api/apps", summary: "全部应用：每款的主推套餐排行、每个套餐的最低价地区和可比地区数、未上架地区" },
  { path: "/api/apps/{app}", summary: "一款应用的全部套餐：各地区排行（plans[].prices）和不比较的地区及原因（plans[].excluded）" },
  { path: "/api/apps/{app}/{plan}/history", summary: "一个套餐的调价记录：各地区本币价格变化，保留原观察时间" },
  { path: "/api/regions", summary: "全部地区：币种、所属大洲、有价格的应用和套餐数" },
  { path: "/api/regions/{region}", summary: "一个地区内全部应用和套餐的价格、排名，以及未上架或未采集的状态" },
  { path: "/api/tiers/{tier}", summary: "同档对比（entry、main、top）：该档每个套餐的各地区排行" },
  { path: "/api/changes", summary: "全部应用最近的调价记录（最多 200 条，新的在前）" },
  { path: "/api/data-health", summary: "数据健康：各应用、套餐和地区的缺价、待核对、过期和采集失败，以及原因和原观察时间" },
  { path: "/feed.xml", summary: "调价 RSS，每次 App Store 调价一条；可加 ?app=claude 只看一款应用，?region=tr 只看一个地区，?dir=down 只看降价（up 为涨价）" },
];

/** Fields of one ranked price (`prices[]`, `lowest`, `price`). */
export const PRICE_FIELDS: [string, string][] = [
  ["code / name", "地区代码和名称"],
  ["currency / price", "本币代码和本币原价"],
  ["display_price", "App Store 页面显示的价格文字"],
  ["cny / usd", "按采集时汇率折算的人民币 / 美元，仅供比较"],
  ["rank / mark", "按人民币折算从低到高的排名；lowest、highest 或 null"],
  ["vs_us", "相对美区价格的百分比，没有美区价格时为 null"],
  ["vs_monthly", "年付套餐比同地区月付 ×12 省多少（百分比，只用本币标价）"],
  ["tax", "标价不含税时给出税费说明（美国、加拿大），含税时为 null"],
  ["observed_at", "原观察时间（ISO 8601，UTC）"],
  ["source_url", "来源：该地区 App Store 商品页"],
];

/** Fields every response carries. */
export const META_FIELDS: [string, string][] = [
  ["collected_at", "这份价格快照的采集时间"],
  ["source", "数据来源说明"],
  ["fx.source / fx.updated_at", "汇率来源和汇率更新时间"],
  ["stale_days", "超过这个天数的价格不参与排行"],
  ["excluded[].reason", "不比较的原因：unavailable 未上架、missing 页面没有这个套餐、review 多个价格待核对、stale 过期、failed 采集失败、unchecked 尚未采集"],
  ["observed_at", "应用级：这款应用的价格最近一次成功读到的时间；各应用可能分批采集，可早于 collected_at"],
  ["excluded[].last_price", "最后一次读到的当地标价，时间见 observed_at；不参与比较，没有则为 null"],
];

export const USAGE_TERMS = [
  "价格是 App Store 公开商品页在采集时的观察，不是实时报价。转载或展示时请同时注明来源（App Store，可附 source_url）和采集时间（observed_at 或 collected_at），并标明数据来自 " +
    SITE_NAME +
    "、链接回本站。",
  "折算的人民币和美元按采集时的公开汇率计算，仅供比较；美国、加拿大的标价不含税。实际扣款以 App Store 结账页为准。",
  "请原样使用：不要补全缺失价格，不要用月付推算年付，也不要把未上架、缺价、待核对、过期或采集失败的地区当成有价格。",
  "数据只在采集推送后变化。请缓存结果，同一地址轮询不要超过每小时一次，可以先比较 collected_at 再决定是否更新；不要并发批量抓取页面。超量访问可能被限流或拒绝。",
  "接口没有版本号，按现状提供，不保证可用性和完整性；字段可能增加。所有公开接口只读，不提供写入。",
  "应用名称、图标和 App Store 内容的权利属于各自所有者，本站与它们没有关联，也不代表它们认可。",
];

/* ------------------------------------------------------------- English */

const ENDPOINT_SUMMARIES_EN: Record<string, string> = {
  "/api/apps": "Every app: each app's featured plan ranking, each plan's cheapest region and number of comparable regions, and regions where it is not offered",
  "/api/apps/{app}": "Every plan of one app: rankings by region (plans[].prices) and the regions left out with their reason (plans[].excluded)",
  "/api/apps/{app}/{plan}/history": "Recorded price changes of one plan: local price changes by region, with the original observation times",
  "/api/regions": "Every region: currency, continent, and the number of apps and plans with a price",
  "/api/regions/{region}": "Prices and ranks of every app and plan in one region, and which are not offered or not collected",
  "/api/tiers/{tier}": "Same-tier comparison (entry, main, top): the regional rankings of every plan in the tier",
  "/api/changes": "Recent price changes of every app (at most 200, newest first)",
  "/api/data-health": "Data health: missing, needs-review, stale and failed prices by app, plan and region, with reasons and original observation times",
  "/feed.xml": "RSS of price changes, one item per App Store price change; add ?app=claude for one app, ?region=tr for one region and ?dir=down for cuts only (up for rises)",
};
export const ENDPOINTS_I18N: Dict<Endpoint[]> = {
  zh: ENDPOINTS,
  en: ENDPOINTS.map((e) => ({ ...e, summary: ENDPOINT_SUMMARIES_EN[e.path] ?? e.summary })),
};

export const PRICE_FIELDS_I18N: Dict<[string, string][]> = {
  zh: PRICE_FIELDS,
  en: [
    ["code / name", "Region code and name (the API's names are in Chinese)"],
    ["currency / price", "Local currency code and local list price"],
    ["display_price", "The price text shown on the App Store page"],
    ["cny / usd", "Converted to Chinese yuan / US dollars at the exchange rate of the collection, for comparison only"],
    ["rank / mark", "Rank from cheapest to dearest by the CNY conversion; lowest, highest or null"],
    ["vs_us", "Percent difference from the US price; null without a US price"],
    ["vs_monthly", "Yearly plans: percent saved against 12 × the monthly price in the same region (local list prices only)"],
    ["tax", "A tax note when the list price excludes tax (US, Canada); null when tax is included"],
    ["observed_at", "Original observation time (ISO 8601, UTC)"],
    ["source_url", "Source: the region's App Store product page"],
  ],
};

export const META_FIELDS_I18N: Dict<[string, string][]> = {
  zh: META_FIELDS,
  en: [
    ["collected_at", "When this price snapshot was collected"],
    ["source", "Data source"],
    ["fx.source / fx.updated_at", "Exchange rate source and update time"],
    ["stale_days", "Prices older than this many days are not ranked"],
    ["excluded[].reason", "Why a region is not compared: unavailable (not offered), missing (plan not on the page), review (several prices to verify), stale, failed (collection failed), unchecked (not collected yet)"],
    ["observed_at", "On an app: when one of its prices was last read successfully; apps may be collected separately, so it can be earlier than collected_at"],
    ["excluded[].last_price", "The local list price last read, at observed_at; never compared, null when there is none"],
  ],
};

export const CSV_COLUMNS_I18N: Dict<[string, string][]> = {
  zh: CSV_COLUMNS,
  en: [
    ["app_id", "App ID (as in /api/apps)"],
    ["app_name", "App name"],
    ["plan_id", "Plan ID"],
    ["plan_name", "Plan name (Chinese)"],
    ["period", "Billing period: month or year"],
    ["region_code", "Region code (App Store storefront, lower-case ISO 3166)"],
    ["region_name", "Region name (Chinese)"],
    ["status", "ok when ranked; otherwise why it is not compared: unavailable, missing, review, stale, failed, unchecked"],
    ["rank", "Rank from cheapest by the CNY conversion (ok only)"],
    ["local_price", "Local list price on the App Store (ok only)"],
    ["currency", "Local currency code (ISO 4217)"],
    ["display_price", "The price text shown on the App Store page"],
    ["tax_included", "Whether the list price includes tax: yes or no (no for the US and Canada)"],
    ["cny", "Converted to CNY at the exchange rate of the collection (ok only, for comparison)"],
    ["usd", "Converted to USD at the exchange rate of the collection (ok only, for comparison)"],
    ["fx_per_usd", "Exchange rate: local currency per US dollar"],
    ["cny_per_usd", "Exchange rate: yuan per US dollar"],
    ["fx_source", "Exchange rate source"],
    ["fx_updated_at", "Exchange rate update time"],
    ["observed_at", "Original observation time of the price (ISO 8601, UTC); empty when no read succeeded"],
    ["source_url", "Source: the region's App Store product page"],
    ["collected_at", "Collection time of the whole snapshot"],
  ],
};

export const USAGE_TERMS_I18N: Dict<string[]> = {
  zh: USAGE_TERMS,
  en: [
    `Prices are observations of public App Store product pages at collection time, not live quotes. When you republish or display them, credit the source (the App Store, optionally with source_url) and the collection time (observed_at or collected_at), say the data comes from ${SITE_NAME_EN} and link back to this site.`,
    "CNY and USD conversions use the public exchange rate at collection time and are for comparison only; US and Canadian list prices exclude tax. The App Store checkout shows the actual charge.",
    "Use the data as it is: do not fill in missing prices, do not derive yearly prices from monthly ones, and do not treat regions that are not offered, missing, need review, are stale or failed as having a price.",
    "Data changes only after a collection is pushed. Cache the results, poll the same address at most once an hour (compare collected_at first) and do not crawl pages in parallel. Excessive traffic may be rate limited or refused.",
    "The API is unversioned and provided as is, without guarantees of availability or completeness; fields may be added. Every public endpoint is read-only.",
    "App names, icons and App Store content belong to their owners. This site is not affiliated with or endorsed by them.",
  ],
};
