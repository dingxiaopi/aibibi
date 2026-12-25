/**
 * Page titles, descriptions and number formats for the App Store price pages.
 * Shared by the server-rendered HTML and the browser so both say the same thing.
 */
import { SITE_NAME, SITE_NAME_EN } from "./site";
import { withTax, type RegionTax } from "./region-tax";
import { staleApps } from "./app-prices";
import type {
  AppDetailResponse,
  AppsResponse,
  ExcludedReason,
  PlanBoard,
  PlanRef,
  RegionDetailResponse,
  RegionsResponse,
} from "./app-prices";
import type { TierResponse } from "./plan-tiers";
import { formatTime, listJoin, type Dict, type Lang } from "./i18n";
import { planLabelEn, TIERS_EN } from "./names-en";

/** Why a region has no comparable price for a plan. */
export const REASON_NAMES: Record<ExcludedReason, string> = {
  unavailable: "App Store 未上架",
  missing: "页面没有这个套餐",
  review: "多个价格待核对",
  stale: "价格过期或最近采集失败",
  failed: "最近采集失败",
  unchecked: "尚未采集",
};

export const REASON_NAMES_I18N: Dict<Record<ExcludedReason, string>> = {
  zh: REASON_NAMES,
  en: {
    unavailable: "Not offered in this App Store",
    missing: "Plan not on the page",
    review: "Several prices, needs review",
    stale: "Price stale or last collection failed",
    failed: "Last collection failed",
    unchecked: "Not collected yet",
  },
};

/**
 * Names the apps whose prices are all too old to compare, with the day each was
 * last read. On an app's own page only that app matters; null when nothing is stale.
 */
export function staleNotice(list: Pick<AppsResponse, "apps" | "stale_days">, path: string, lang: Lang) {
  const own = /^\/(?:apps|map)\/([a-z0-9-]+)/.exec(path)?.[1];
  const apps = staleApps(list).filter((app) => !own || app.id === own);
  if (!apps.length || /^\/(?:about|guide|developers|changes|data-health)$/.test(path)) return null;
  const day = (iso: string) => formatTime(iso, lang).slice(0, 10);
  // Apps read on the same day share one date.
  const days = new Map<string, string[]>();
  for (const app of apps) days.set(day(app.observed_at!), [...(days.get(day(app.observed_at!)) ?? []), app.name]);
  const names = [...days].map(([date, items]) =>
    lang === "en" ? `${listJoin(items, lang)} (last observed ${date})` : `${listJoin(items, lang)}（最后看到 ${date}）`,
  );
  return lang === "en"
    ? `Not updated for more than ${list.stale_days} days: ${names.join("; ")}. Rankings and savings are paused until the next collection; plan and region pages still list the last observed local prices. Check the App Store before you buy.`
    : `价格超过 ${list.stale_days} 天没有更新：${names.join("；")}。排行和省钱结论暂停，等下次采集后恢复；套餐页和地区页仍列出最后看到的当地标价，购买前请到 App Store 核对。`;
}

export type PageMeta = { title: string; description: string };

const grouped = (text: string) => text.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const yuan = (value: number) => `¥${grouped(value.toFixed(2))}`;
export const dollars = (value: number) => `$${grouped(value.toFixed(2))}`;
export const money = (value: number, currency: "CNY" | "USD") =>
  currency === "USD" ? dollars(value) : yuan(value);
export const signedPercent = (value: number) => `${value > 0 ? "+" : ""}${value}%`;

/** The converted amount readers see first: USD on the English site, CNY on the Chinese one. */
export const mainCurrency = (lang: Lang): "CNY" | "USD" => (lang === "en" ? "USD" : "CNY");
/** "$9.99" on the English site, "¥71.80" on the Chinese one. */
export const approx = (value: { cny: number; usd: number }, lang: Lang) =>
  lang === "en" ? dollars(value.usd) : yuan(value.cny);

/** "5%–15%" for a published rate range, otherwise null. */
export function taxRange(tax: RegionTax | null) {
  if (!tax || tax.min === undefined || tax.max === undefined) return null;
  const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
  return `${pct(tax.min)}–${pct(tax.max)}`;
}

/** One line on a tax-exclusive price: the estimated checkout range, or that tax is added. */
export function taxLine(amount: number, tax: RegionTax | null, currency: "CNY" | "USD", lang: Lang = "zh") {
  if (!tax) return null;
  const range = withTax(amount, tax);
  if (lang === "en")
    return range
      ? `excl. tax · about ${money(range[0], currency)}–${money(range[1], currency)} with tax`
      : "excl. tax · sales tax added at checkout";
  return range ? `不含税 · 含税约 ${money(range[0], currency)}–${money(range[1], currency)}` : "不含税 · 结账另加销售税";
}

/** "（不含税）" / " (excl. tax)" after a tax-exclusive list price. */
export const exclTax = (lang: Lang) => (lang === "en" ? " (excl. tax)" : "（不含税）");

/** A yearly price against twelve months of the monthly plan in the same region. */
export function yearlySaving(value: number, lang: Lang = "zh") {
  if (lang === "en") {
    if (value > 0) return `${value}% less than monthly`;
    if (value < 0) return `${-value}% more than monthly`;
    return "same as monthly ×12";
  }
  if (value > 0) return `比月付省 ${value}%`;
  if (value < 0) return `比月付贵 ${-value}%`;
  return "与月付 ×12 相同";
}

/** Observation times are shown in China Standard Time, the site's audience. */
export const beijingTime = (iso: string) => formatTime(iso, "zh");

export const planName = (plan: PlanRef, lang: Lang = "zh") =>
  lang === "en"
    ? `${planLabelEn(plan.label)}${plan.period === "year" ? "" : " monthly"}`
    : `${plan.label}${plan.period === "year" ? "" : " 月付"}`;

/** "主力档" / "Standard tier". */
export const tierLabel = (tier: { id: string; name: string }, lang: Lang = "zh") =>
  lang === "en" ? `${TIERS_EN[tier.id]?.name ?? tier.name} tier` : `${tier.name}档`;
/** The tier's one-line summary in one language. */
export const tierSummary = (tier: { id: string; summary: string }, lang: Lang = "zh") =>
  lang === "en" ? (TIERS_EN[tier.id]?.summary ?? tier.summary) : tier.summary;
/** "月付" / "monthly". */
export const PERIOD_LABELS: Dict<Record<"month" | "year", string>> = {
  zh: { month: "月付", year: "年付" },
  en: { month: "monthly", year: "yearly" },
};

/** Every compared app, in config order; a test keeps it in step with config/app-store.json. */
export const APP_NAMES = "ChatGPT、Claude、Gemini、Grok、Perplexity、Copilot、Poe、Mistral Vibe、Character.AI";
/** The first few app names, for titles and descriptions too short to name every app. */
const leadingApps = (count: number) => APP_NAMES.split("、").slice(0, count).join("、");
const APP_COUNT = APP_NAMES.split("、").length;
/** The app names in one language's list style. */
export const appNames = (lang: Lang) => listJoin(APP_NAMES.split("、"), lang);
const leadingAppsEn = (count: number) => APP_NAMES.split("、").slice(0, count).join(", ");

/** The newest day a price of this plan was read, when none is recent enough to compare. */
export function lastSeenDay(board: PlanBoard, lang: Lang) {
  if (board.lowest) return null;
  const times = board.excluded.flatMap((e) => (e.last_price && e.observed_at ? [e.observed_at] : []));
  if (!times.length) return null;
  return formatTime(times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)), lang).slice(0, 10);
}

export function boardSummary(board: PlanBoard, lang: Lang = "zh") {
  const { lowest, highest, us } = board;
  const name = planName(board.plan, lang);
  const seen = lastSeenDay(board, lang);
  if (seen)
    return lang === "en"
      ? `${name} App Store prices were last observed on ${seen} and are too old to rank. The local list prices seen then are listed by region.`
      : `${name} 各地区 App Store 价格最后看到于 ${seen}，已经过期，暂停排行；按地区列出当时的当地标价。`;
  if (lang === "en") {
    if (!lowest) return `${name} has no comparable App Store price yet.`;
    const parts = [
      `${name} has comparable App Store prices in ${board.prices.length} regions`,
      `the cheapest is ${lowest.name} at ${lowest.display_price}, about ${dollars(lowest.usd)}`,
    ];
    if (highest && board.save_vs_highest !== null)
      parts.push(`${board.save_vs_highest}% less than the most expensive, ${highest.name} (about ${dollars(highest.usd)})`);
    if (us && board.save_vs_us !== null && lowest.code !== "us")
      parts.push(`${board.save_vs_us}% less than the US (${us.display_price})`);
    return parts.join("; ") + ".";
  }
  if (!lowest) return `${name} 暂无可比较的 App Store 价格。`;
  const parts = [
    `${name} 在 ${board.prices.length} 个地区的 App Store 有可比价格`,
    `最低是${lowest.name}，${lowest.display_price}，约 ${yuan(lowest.cny)}`,
  ];
  if (highest && board.save_vs_highest !== null)
    parts.push(`比最高的${highest.name}（约 ${yuan(highest.cny)}）便宜 ${board.save_vs_highest}%`);
  if (us && board.save_vs_us !== null && lowest.code !== "us")
    parts.push(`比美区（${us.display_price}）便宜 ${board.save_vs_us}%`);
  return parts.join("，") + "。";
}

export function homeMeta(list: AppsResponse | null, lang: Lang = "zh"): PageMeta {
  const count = list?.apps.length || APP_COUNT;
  if (lang === "en")
    return {
      title: `Where are ${leadingAppsEn(2)} and ${count - 2} more AI subscriptions cheapest on the App Store · ${SITE_NAME_EN}`,
      description: `Compare App Store subscription prices of ${count} AI apps, including ${leadingAppsEn(5)}, across ${list ? `${list.regions} regions` : "regions"}: local list prices converted to USD and CNY, with the cheapest region, the difference from the US and the real collection time.`,
    };
  const regions = list ? `${list.regions} 个地区` : "各地区";
  return {
    title: `${leadingApps(2)} 等 ${count} 款 AI 订阅哪个区 App Store 最便宜 · ${SITE_NAME}`,
    description: `对比 ${leadingApps(5)} 等 ${count} 款 AI 应用在 ${regions} App Store 的订阅价格，本币标价折算人民币与美元，标注最低价、相对美区价格和真实采集时间。`,
  };
}

/** The board shown on /apps/:app (featured plan) or /apps/:app/:plan. */
export function selectedBoard(detail: AppDetailResponse, planId?: string) {
  if (planId) return detail.plans.find((b) => b.plan.id === planId) ?? null;
  return detail.plans.find((b) => b.plan.id === detail.featured) ?? detail.plans[0] ?? null;
}

export function appMeta(detail: AppDetailResponse, planId?: string, lang: Lang = "zh"): PageMeta {
  const board = selectedBoard(detail, planId);
  if (lang === "en") {
    if (!board)
      return { title: `${detail.app.name} App Store prices · ${SITE_NAME_EN}`, description: `${detail.app.name} has no registered plan yet.` };
    return {
      title: planId
        ? `Where is ${planName(board.plan, lang)} cheapest · App Store prices by region · ${SITE_NAME_EN}`
        : `${detail.app.name} App Store subscription prices by region · ${SITE_NAME_EN}`,
      description: boardSummary(board, lang),
    };
  }
  if (!board)
    return { title: `${detail.app.name} App Store 价格 · ${SITE_NAME}`, description: `${detail.app.name} 暂无已登记套餐。` };
  return {
    title: planId
      ? `${planName(board.plan)} 哪个区最便宜 · App Store 各地区价格排行 · ${SITE_NAME}`
      : `${detail.app.name} 各地区 App Store 订阅价格对比 · ${SITE_NAME}`,
    description: boardSummary(board),
  };
}

export function regionsMeta(list: RegionsResponse, lang: Lang = "zh"): PageMeta {
  if (lang === "en")
    return {
      title: `AI subscription prices by App Store region · ${SITE_NAME_EN}`,
      description: `Subscription prices of ${appNames(lang)} in ${list.regions.length} App Store regions: local list prices with USD and CNY conversions, region by region.`,
    };
  return {
    title: `各地区 App Store AI 订阅价格 · ${SITE_NAME}`,
    description: `${list.regions.length} 个地区的 App Store 中 ${APP_NAMES} 订阅价格，按地区查看本币标价与人民币折算。`,
  };
}

/** How a region's comparable prices stand against the US: the numbers first, for search results and answers. */
export function regionSummary(detail: RegionDetailResponse, lang: Lang = "zh") {
  const { region } = detail;
  const priced = detail.apps.flatMap((a) => a.plans.flatMap(({ plan, price }) => (price ? [{ plan, price }] : [])));
  if (!priced.length) return null;
  const count = priced.length;
  const en = lang === "en";
  const intro = en
    ? `The ${region.name} App Store has comparable prices for ${count} AI subscription plan${count === 1 ? "" : "s"}`
    : `${region.name} App Store 有 ${count} 个 AI 订阅套餐的可比价格`;
  if (region.code === "us") {
    const lowest = priced.filter((p) => p.price.rank === 1).length;
    return en
      ? `${intro}; ${lowest || "none"} of them ${lowest > 1 ? "are" : "is"} the lowest list price of any region.`
      : `${intro}，${lowest ? `其中 ${lowest} 个是各地区最低标价` : "没有一个是各地区最低标价"}。`;
  }
  const compared = priced.filter((p) => p.price.vs_us !== null);
  if (!compared.length) return `${intro}${en ? "." : "。"}`;
  const cheaper = compared.filter((p) => p.price.vs_us! < 0);
  if (!cheaper.length) return en ? `${intro}; none is cheaper than in the US.` : `${intro}，没有一个比美区便宜。`;
  const { plan, price } = cheaper.reduce((a, b) => (b.price.vs_us! < a.price.vs_us! ? b : a));
  const tax = price.tax ? exclTax(lang) : "";
  // A list price already in the reader's currency needs no conversion.
  const about = price.currency === mainCurrency(lang) ? "" : `${en ? ", about" : "，约"} ${approx(price, lang)}`;
  return en
    ? `${intro}; ${cheaper.length} ${cheaper.length === 1 ? "is" : "are"} cheaper than in the US. The biggest gap is ${planName(plan, lang)} at ${price.display_price}${tax}${about}, ${-price.vs_us!}% less than the US.`
    : `${intro}，${cheaper.length} 个比美区便宜；差得最多的是 ${planName(plan)}，${price.display_price}${tax}${about}，比美区低 ${-price.vs_us!}%。`;
}

export function regionMeta(detail: RegionDetailResponse, lang: Lang = "zh"): PageMeta {
  const region = detail.region;
  const listed = detail.apps.filter((a) => a.status !== "unavailable").map((a) => a.app.name);
  const summary = regionSummary(detail, lang);
  if (lang === "en")
    return {
      title: `AI subscription prices in the ${region.name} App Store · ${SITE_NAME_EN}`,
      description: summary ?? (listed.length
        ? `${listJoin(listed, lang)} subscription prices in the ${region.name} App Store (${region.currency}), with USD and CNY conversions, the difference from the US and each plan's global rank.`
        : `The ${region.name} App Store currently offers none of ${appNames(lang)}.`),
    };
  return {
    title: `${region.name} App Store AI 订阅价格 · ${SITE_NAME}`,
    description: summary ?? (listed.length
      ? `${region.name} App Store 的 ${listed.join("、")} 订阅价格（${region.currency}），附人民币折算、相对美区价格与各套餐全球排名。`
      : `${region.name} App Store 目前未上架 ${APP_NAMES}。`),
  };
}

export const aboutMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? {
        title: `About the data · ${SITE_NAME_EN}`,
        description: `Where ${SITE_NAME_EN}'s App Store prices come from, how they are collected, and how exchange rates and taxes are handled.`,
      }
    : {
        title: `数据说明 · ${SITE_NAME}`,
        description: `${SITE_NAME} 的 App Store 价格来源、采集方式、汇率与税费口径说明。`,
      };

export const changesMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? {
        title: `App Store price changes · AI subscription price history · ${SITE_NAME_EN}`,
        description: `Recorded App Store subscription price changes of ${appNames(lang)} in every region, measured on local list prices, with the original observation times.`,
      }
    : {
        title: `App Store 价格动态 · AI 订阅调价记录 · ${SITE_NAME}`,
        description: `${APP_NAMES} 在各地区 App Store 的订阅调价记录，按本币标价计算涨跌，保留原观察时间。`,
      };

/** Plan names of a tier, monthly before yearly, without repeating a plan family. */
export function tierPlanNames(res: TierResponse, lang: Lang = "zh") {
  const boards = res.apps.flatMap((a) => a.plans);
  const month = boards
    .filter((b) => b.plan.period === "month")
    .map((b) => (lang === "en" ? planLabelEn(b.plan.label) : b.plan.label));
  return month.length ? month : boards.map((b) => planName(b.plan, lang));
}

export function tierMeta(res: TierResponse, lang: Lang = "zh"): PageMeta {
  const names = tierPlanNames(res, lang);
  if (lang === "en")
    return {
      title: `${tierLabel(res.tier, lang)} AI subscriptions side by side · App Store prices in one region · ${SITE_NAME_EN}`,
      description: `${tierSummary(res.tier, lang)}. Compare ${names.length ? listJoin(names, lang) : "the plans"} side by side in one App Store region and see each plan's cheapest region; monthly and yearly plans are compared separately, with real collection times.`,
    };
  return {
    title: `${res.tier.name}档 AI 订阅横向对比 · 同一地区各家 App Store 价格 · ${SITE_NAME}`,
    description: `${res.tier.summary}。${names.length ? `把 ${names.join("、")} 放在同一地区` : "同一地区"}并排比较 App Store 标价，并列出每个套餐最便宜的地区；月付、年付分开比较，保留真实采集时间。`,
  };
}

export const notFoundMeta = (lang: Lang = "zh"): PageMeta =>
  lang === "en"
    ? { title: `Page not found · ${SITE_NAME_EN}`, description: "No such app, plan or region." }
    : { title: `页面不存在 · ${SITE_NAME}`, description: "没有找到这个应用、套餐或地区。" };

/** Paragraphs of the data notes, shown on the about page and below price tables. */
export const DATA_NOTES: [string, string][] = [
  [
    "价格从哪里来",
    "直接读取各地区 App Store 公开商品页里的应用内购买列表，核对地区、应用和套餐名称后记录。每条价格保留采集时间和来源链接，不使用第三方或竞品数据，也不推算缺失的价格。",
  ],
  [
    "人民币和美元怎么算",
    "按公开汇率把本币标价折算成人民币和美元，只用于比较，不等于实际扣款金额。银行汇差、手续费和礼品卡溢价都没有计入。",
  ],
  [
    "税费",
    "按 Apple 的说明，除美国和加拿大外，各地区 App Store 标价都已含税；美国、加拿大在结账时另加销售税，页面标为「不含税」。加拿大按税务局公布的 GST/HST 与省税合计 5%–15% 估算含税价区间；美国各州税率不同，不做估算。排行始终按标价，不按估算价。实际扣款以 App Store 结账页面为准。",
  ],
  [
    "哪些地区不参与排行",
    "App Store 明确未上架、页面没有该套餐、同一套餐出现多个价格待核对、最近采集失败或超过 7 天未更新的价格，都不参与排行，会单独列出原因。",
  ],
  [
    "促销价和试用价",
    "同一套餐同时在卖多个价格时（例如促销价、试用入口），只跟踪标准订阅价；标准价和其他入口价格不一致时记为待核对，不参与排行，不猜测实际扣款金额。",
  ],
  [
    "Copilot 为什么是 Microsoft 365 套餐",
    "Microsoft Copilot 应用在 App Store 内销售的订阅就是 Microsoft 365 Premium、Personal 和 Family，本站按应用内购买名称原样列出。同一套餐在不同订阅组里价格不一致时记为待核对，不参与排行。",
  ],
  [
    "值不值得跨区怎么判断",
    "比较对比地区和最便宜地区的标价：差价至少 10%、一年至少省 ¥600，标为「值得考虑」；差价至少 5%、一年至少省 ¥240，标为「有该区账户再考虑」；再少就是「不建议换区」。月付按 12 个月计。礼品卡溢价、汇损和换区的麻烦没有公开数据，不计入，只列出溢价超过多少就不省钱。",
  ],
  [
    "能不能用别的地区购买",
    "能否在某个地区购买取决于 Apple 账户所在地区和付款方式。本站只记录公开标价，不提供换区、代充或账号服务。",
  ],
];

export const DATA_NOTES_EN: [string, string][] = [
  [
    "Where the prices come from",
    "We read the in-app purchase list on each region's public App Store product page and record a price after checking the region, app and plan name. Every price keeps its collection time and source link. No third-party or competitor data is used, and missing prices are never estimated.",
  ],
  [
    "How USD and CNY are converted",
    "Local list prices are converted to US dollars and Chinese yuan at public exchange rates, for comparison only; this is not the amount you will be charged. Bank spreads, card fees and gift card premiums are not included.",
  ],
  [
    "Tax",
    "According to Apple, App Store prices include tax in every region except the United States and Canada, where sales tax is added at checkout; those prices are marked \"excl. tax\". For Canada an estimated range with tax is shown from the published 5%–15% combined GST/HST and provincial rates; US state rates vary and are not estimated. Rankings always use list prices, never estimates. The App Store checkout shows the final amount.",
  ],
  [
    "Which regions are left out of rankings",
    "Prices are not ranked when the App Store does not offer the app, the page lacks the plan, the same plan shows several prices that need review, the last collection failed, or the price is more than 7 days old. Each of these is listed with its reason.",
  ],
  [
    "Promotions and trials",
    "When a plan is sold at several prices at once (a promotion or a trial entry, for example), only the standard subscription price is tracked. If the standard price and another entry disagree, the price is marked for review and not ranked; the actual charge is never guessed.",
  ],
  [
    "Why Copilot lists Microsoft 365 plans",
    "The subscriptions sold in the Microsoft Copilot app are Microsoft 365 Premium, Personal and Family, listed here under their in-app purchase names. When the same plan has different prices in different subscription groups it is marked for review and not ranked.",
  ],
  [
    "How \"worth it\" is judged",
    "The list price in your comparison region is compared with the cheapest region. At least 10% and CNY 600 a year less is \"worth considering\"; at least 5% and CNY 240 a year is \"only with an account there\"; anything less is \"not worth switching\". Monthly plans count twelve months. Gift card premiums, exchange losses and the effort of switching have no public data, so they are left out and the break-even margin is shown instead.",
  ],
  [
    "Can I buy in another region",
    "Whether you can buy in a region depends on your Apple Account's country or region and your payment method. This site only records public list prices and offers no region switching, top-up or account services.",
  ],
];
export const DATA_NOTES_I18N: Dict<[string, string][]> = { zh: DATA_NOTES, en: DATA_NOTES_EN };
