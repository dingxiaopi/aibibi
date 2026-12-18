/**
 * Page titles, descriptions and number formats for the App Store price pages.
 * Shared by the server-rendered HTML and the browser so both say the same thing.
 */
import { SITE_NAME } from "./site";
import { withTax, type RegionTax } from "./region-tax";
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

/** Why a region has no comparable price for a plan. */
export const REASON_NAMES: Record<ExcludedReason, string> = {
  unavailable: "App Store 未上架",
  missing: "页面没有这个套餐",
  review: "多个价格待核对",
  stale: "价格过期或最近采集失败",
  failed: "最近采集失败",
  unchecked: "尚未采集",
};

export type PageMeta = { title: string; description: string };

const grouped = (text: string) => text.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const yuan = (value: number) => `¥${grouped(value.toFixed(2))}`;
export const dollars = (value: number) => `$${grouped(value.toFixed(2))}`;
export const money = (value: number, currency: "CNY" | "USD") =>
  currency === "USD" ? dollars(value) : yuan(value);
export const signedPercent = (value: number) => `${value > 0 ? "+" : ""}${value}%`;

/** "5%–15%" for a published rate range, otherwise null. */
export function taxRange(tax: RegionTax | null) {
  if (!tax || tax.min === undefined || tax.max === undefined) return null;
  const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
  return `${pct(tax.min)}–${pct(tax.max)}`;
}

/** One line on a tax-exclusive price: the estimated checkout range, or that tax is added. */
export function taxLine(amount: number, tax: RegionTax | null, currency: "CNY" | "USD") {
  if (!tax) return null;
  const range = withTax(amount, tax);
  return range ? `不含税 · 含税约 ${money(range[0], currency)}–${money(range[1], currency)}` : "不含税 · 结账另加销售税";
}

/** A yearly price against twelve months of the monthly plan in the same region. */
export function yearlySaving(value: number) {
  if (value > 0) return `比月付省 ${value}%`;
  if (value < 0) return `比月付贵 ${-value}%`;
  return "与月付 ×12 相同";
}

/** Observation times are shown in China Standard Time, the site's audience. */
export function beijingTime(iso: string) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "时间未知";
  return `${new Date(at + 8 * 3_600_000).toISOString().slice(0, 16).replace("T", " ")} (UTC+8)`;
}

export const planName = (plan: PlanRef) =>
  `${plan.label}${plan.period === "year" ? "" : " 月付"}`;

/** Every compared app, in config order; a test keeps it in step with config/app-store.json. */
export const APP_NAMES = "ChatGPT、Claude、Gemini、Grok、Perplexity、Copilot、Poe、Mistral Vibe、Character.AI";
/** The first few app names, for titles and descriptions too short to name every app. */
const leadingApps = (count: number) => APP_NAMES.split("、").slice(0, count).join("、");
const APP_COUNT = APP_NAMES.split("、").length;

export function boardSummary(board: PlanBoard) {
  const { lowest, highest, us } = board;
  const name = planName(board.plan);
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

export function homeMeta(list: AppsResponse | null): PageMeta {
  const regions = list ? `${list.regions} 个地区` : "各地区";
  const count = list?.apps.length || APP_COUNT;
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

export function appMeta(detail: AppDetailResponse, planId?: string): PageMeta {
  const board = selectedBoard(detail, planId);
  if (!board)
    return { title: `${detail.app.name} App Store 价格 · ${SITE_NAME}`, description: `${detail.app.name} 暂无已登记套餐。` };
  return {
    title: planId
      ? `${planName(board.plan)} 哪个区最便宜 · App Store 各地区价格排行 · ${SITE_NAME}`
      : `${detail.app.name} 各地区 App Store 订阅价格对比 · ${SITE_NAME}`,
    description: boardSummary(board),
  };
}

export function regionsMeta(list: RegionsResponse): PageMeta {
  return {
    title: `各地区 App Store AI 订阅价格 · ${SITE_NAME}`,
    description: `${list.regions.length} 个地区的 App Store 中 ${APP_NAMES} 订阅价格，按地区查看本币标价与人民币折算。`,
  };
}

export function regionMeta(detail: RegionDetailResponse): PageMeta {
  const region = detail.region;
  const listed = detail.apps.filter((a) => a.status !== "unavailable").map((a) => a.app.name);
  return {
    title: `${region.name} App Store AI 订阅价格 · ${SITE_NAME}`,
    description: listed.length
      ? `${region.name} App Store 的 ${listed.join("、")} 订阅价格（${region.currency}），附人民币折算、相对美区价格与各套餐全球排名。`
      : `${region.name} App Store 目前未上架 ${APP_NAMES}。`,
  };
}

export const aboutMeta = (): PageMeta => ({
  title: `数据说明 · ${SITE_NAME}`,
  description: `${SITE_NAME} 的 App Store 价格来源、采集方式、汇率与税费口径说明。`,
});

export const changesMeta = (): PageMeta => ({
  title: `App Store 价格动态 · AI 订阅调价记录 · ${SITE_NAME}`,
  description: `${APP_NAMES} 在各地区 App Store 的订阅调价记录，按本币标价计算涨跌，保留原观察时间。`,
});

/** Plan names of a tier, monthly before yearly, without repeating a plan family. */
export function tierPlanNames(res: TierResponse) {
  const boards = res.apps.flatMap((a) => a.plans);
  const month = boards.filter((b) => b.plan.period === "month").map((b) => b.plan.label);
  return month.length ? month : boards.map((b) => planName(b.plan));
}

export function tierMeta(res: TierResponse): PageMeta {
  const names = tierPlanNames(res);
  return {
    title: `${res.tier.name}档 AI 订阅横向对比 · 同一地区各家 App Store 价格 · ${SITE_NAME}`,
    description: `${res.tier.summary}。${names.length ? `把 ${names.join("、")} 放在同一地区` : "同一地区"}并排比较 App Store 标价，并列出每个套餐最便宜的地区；月付、年付分开比较，保留真实采集时间。`,
  };
}

export const notFoundMeta = (): PageMeta => ({
  title: `页面不存在 · ${SITE_NAME}`,
  description: "没有找到这个应用、套餐或地区。",
});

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
    "能不能用别的地区购买",
    "能否在某个地区购买取决于 Apple 账户所在地区和付款方式。本站只记录公开标价，不提供换区、代充或账号服务。",
  ],
];
