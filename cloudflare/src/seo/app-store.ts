/**
 * Server-rendered App Store price pages. The text is for crawlers and the first
 * paint; the same API responses are embedded as initial data for the browser.
 * Independent of the shop catalog.
 *
 * Every page exists in Chinese (bare paths, the default) and English (/en/...).
 * English pages use the same snapshot with English names (`localize`).
 */
import {
  AREA_NAMES,
  appDetail,
  appsResponse,
  regionDetail,
  regionsByPrice,
  regionsResponse,
  type AppsResponse,
  type Area,
  type PlanBoard,
  type Snapshot,
  type SnapshotMeta,
} from "../../shared/app-prices";
import {
  DATA_NOTES_I18N,
  PERIOD_LABELS,
  REASON_NAMES_I18N,
  aboutMeta,
  appMeta,
  approx,
  changesMeta,
  boardSummary,
  dollars,
  exclTax,
  homeMeta,
  mainCurrency,
  notFoundMeta,
  planName,
  regionMeta,
  regionsMeta,
  selectedBoard,
  signedPercent,
  staleNotice,
  taxLine,
  taxRange,
  tierLabel,
  tierMeta,
  tierSummary,
  yearlySaving,
  yuan,
  type PageMeta,
} from "../../shared/app-store-meta";
import { DEFAULT_TIER, TIERS, tierRegion, tierResponse, type Period } from "../../shared/plan-tiers";
import { DEMO_MODE, SITE_NAME, SITE_NAME_EN, siteName, siteOrigin } from "../../shared/site";
import {
  HTML_LANG,
  LANGS,
  PAGE_PATH,
  formatTime,
  listJoin,
  localePath,
  localizeLinks,
  splitLang,
  type Dict,
  type Lang,
} from "../../shared/i18n";
import { localize } from "../../shared/names-en";
import { WORTH_LABELS, homeVerdictText, homeVerdicts, verdict, verdictCaveat, verdictText } from "../../shared/verdict";
import { loadSnapshot, snapshotNow } from "../official-data";
import { readChanges, readHistory } from "../price-history";
import type { ChangesResponse, PriceHistoryResponse } from "../../shared/price-history";
import { escapeHtml, safeJson } from "./content";
import { developersPage } from "./developers";
import { aboutLd, appLd, breadcrumbLd, FEED_PATH, homeLd, type Crumb } from "./structured-data";
import { healthPage } from "./data-health";
import { ogCard, ogImagePath, OG_HEIGHT, OG_WIDTH } from "../../shared/og-card";
import { guidePage } from "./guide";
import { mapPage } from "./price-map";
import { giftCardText, paymentText, PAYMENT_SOURCE } from "../../shared/payment-methods";
import { plannerPage } from "./planner";

/** A server-rendered page in either language. */
export const appStorePage = (path: string) => {
  const split = splitLang(path);
  // "/en" itself redirects to "/en/".
  return path !== "/en" && PAGE_PATH.test(split.path);
};

type Page = PageMeta & {
  content: string;
  initial: Record<string, unknown>;
  missing: boolean;
  /** The plan whose recorded price changes are added to this page. */
  history?: { app: string; plan: string };
  /** The page lists the change feed in place of CHANGES_SLOT. */
  changes?: true;
  /** schema.org objects, written as JSON-LD. */
  jsonLd: Record<string, unknown>[];
};

const delta = (value: number | null) => (value === null ? "" : signedPercent(value));
const time = (iso: string, lang: Lang) => `<time datetime="${escapeHtml(iso)}">${formatTime(iso, lang)}</time>`;

const AREA_NAMES_EN: Record<Area, string> = {
  asia: "Asia",
  americas: "Americas",
  europe: "Europe",
  africa: "Africa",
  oceania: "Oceania",
};

const zh = {
  noPrices: "<p>暂无可比较的 App Store 价格。</p>",
  lastPrices: "最后一次采集到的当地标价（已过期，不参与排行）",
  lastHead: "<th>地区</th><th>标价</th><th>采集时间</th>",
  lowest: "最低",
  highest: "最高",
  yearlyNote: (monthly: string) => `<p>年付与月付的对比使用同一地区的本币标价：年付 ÷（${monthly} × 12）。</p>`,
  untaxed: (names: string[]) => `<p>${names.join("、")}的 App Store 标价不含税，结账时另加税；排行按标价计算。</p>`,
  boardCaption: (plan: string) => `${plan} · App Store 各地区价格（按人民币折算从低到高）`,
  boardHead: (yearly: boolean) =>
    `<th>排名</th><th>地区</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th>${yearly ? "<th>年付对比月付</th>" : ""}<th>状态</th><th>采集时间</th>`,
  historyTitle: (plan: string) => `${plan} 调价记录`,
  noChangesSince: (since: string) => `自 ${since} 开始记录，各地区价格还没有变化。`,
  noRecords: "还没有价格记录。",
  historyHead: "<th>时间</th><th>地区</th><th>原价</th><th>新价</th><th>变化</th>",
  changesHead: "<th>时间</th><th>套餐</th><th>地区</th><th>原价</th><th>新价</th><th>变化</th>",
  changesTitle: "App Store 价格动态",
  changesFoot: `<p>涨跌按本币标价计算，不受汇率影响。<a href="${FEED_PATH}">RSS 订阅</a> · <a href="/about">数据说明</a></p>`,
  changesCrumb: "价格动态",
  notes: (data: SnapshotMeta) =>
    `<p>人民币与美元折算使用 ${escapeHtml(data.fx.source)} 汇率（${escapeHtml(data.fx.updated_at)}），仅作比较；超过 ${data.stale_days} 天未更新的价格不参与排行。<a href="/about">数据说明</a></p>`,
  homeLowest: (region: string, price: string, converted: string) => `：最低${region} ${price}，约 ${converted}`,
  noComparable: "：暂无可比价格",
  tiersHeading: "同档横向对比",
  byRegion: '<p><a href="/regions">按地区查看</a></p>',
  aboutTitle: "数据说明",
  aboutLast: (at: string) =>
    `<p>最近采集：${at}。<a href="/data-health">数据健康</a>列出各地区的缺价、待核对和采集失败。</p>`,
  otherLowest: (region: string, converted: string) => `：最低 ${region} 约 ${converted}`,
  planHeading: (plan: string) => `${plan} 各地区 App Store 价格`,
  appHeading: (app: string) => `${app} 各地区 App Store 订阅价格`,
  otherPlans: (app: string) => `${app} 其他套餐`,
  unavailable: (names: string) => `<p>未上架地区：${names}。</p>`,
  sideBySide: (region: string, period: string) => `${region} · ${period}并排价格`,
  tierCaption: (tier: string, period: string, region: string) =>
    `${tier}${period}套餐在${region} App Store 的价格（按各家最低价从低到高）`,
  tierHead: "<th>套餐</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>全球排名</th><th>采集时间</th>",
  rank: (rank: number, total: number) => `第 ${rank} / ${total}`,
  withoutTier: (apps: string[], tier: string, period: string) => `<p>${apps.join("、")}没有${tier}${period}套餐。</p>`,
  noComparableCell: "暂无可比较的 App Store 价格",
  tierTitle: (tier: string) => `${tier} AI 订阅横向对比`,
  cheapestHeading: "每个套餐最便宜的地区",
  cheapestHead: "<th>套餐</th><th>最便宜地区</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th><th>采集时间</th>",
  tierCrumb: (tier: string) => `${tier}对比`,
  regionsItem: (currency: string, plans: number) => `（${currency}，${plans} 个套餐有价格）`,
  overall: "整体哪个区最便宜？",
  overallText: (items: string) => `<p>按所有可比套餐相对美区差价的中位数，最便宜的是${items}。每个套餐的最低价可能在别的地区。</p>`,
  regionsTitle: "按地区查看 App Store 价格",
  regionsCrumb: "按地区",
  notOffered: (region: string, app: string) => `${region} App Store 未上架 ${app}。`,
  regionNoPrice: "暂无可比较价格",
  regionHead: "<th>套餐</th><th>标价</th><th>折合人民币</th><th>相对美区</th><th>便宜程度排名</th>",
  regionTax: (region: string, note: string, range: string | null, source: string) =>
    `<p>${region} App Store 的标价不含税：${note}。${range ? `按 ${range} 估算含税价区间，仅供参考。` : "各地税率不同，本站不估算含税价。"}<a href="${source}" rel="noreferrer">税率来源</a></p>`,
  regionTitle: (region: string) => `${region} App Store AI 订阅价格`,
  payment: (text: string, source: string) =>
    `<p>${text}<a href="${source}" rel="noreferrer">Apple 官方列表</a> · <a href="/guide">购买教程</a></p>`,
  buying: (text: string) => `<p>${text}<a href="/guide">购买教程</a></p>`,
  allRegions: '<p><a href="/regions">全部地区</a></p>',
  notFound: `<h1>页面不存在</h1><p>没有找到这个应用、套餐、档位或地区。<a href="/">返回首页</a></p>`,
  feedTitle: `${SITE_NAME} · App Store 调价记录`,
};
const en: typeof zh = {
  noPrices: "<p>No comparable App Store price yet.</p>",
  lastPrices: "Local list prices last collected (out of date, not ranked)",
  lastHead: "<th>Region</th><th>List price</th><th>Collected</th>",
  lowest: "Lowest",
  highest: "Highest",
  yearlyNote: (monthly: string) =>
    `<p>Yearly against monthly uses local list prices in the same region: yearly ÷ (${monthly} × 12).</p>`,
  untaxed: (names: string[]) =>
    `<p>App Store list prices in ${names.join(" and ")} exclude tax, which is added at checkout; rankings use list prices.</p>`,
  boardCaption: (plan: string) => `${plan} · App Store prices by region (cheapest first, by converted price)`,
  boardHead: (yearly: boolean) =>
    `<th>Rank</th><th>Region</th><th>List price</th><th>In USD</th><th>In CNY</th><th>vs US</th>${yearly ? "<th>Yearly vs monthly</th>" : ""}<th>Mark</th><th>Collected</th>`,
  historyTitle: (plan: string) => `${plan} price changes`,
  noChangesSince: (since: string) => `Recorded since ${since}; no region's price has changed yet.`,
  noRecords: "No prices recorded yet.",
  historyHead: "<th>Time</th><th>Region</th><th>Old price</th><th>New price</th><th>Change</th>",
  changesHead: "<th>Time</th><th>Plan</th><th>Region</th><th>Old price</th><th>New price</th><th>Change</th>",
  changesTitle: "App Store price changes",
  changesFoot: `<p>Changes are measured on local list prices, unaffected by exchange rates. <a href="${FEED_PATH}">RSS feed</a> · <a href="/about">About the data</a></p>`,
  changesCrumb: "Price changes",
  notes: (data: SnapshotMeta) =>
    `<p>USD and CNY conversions use ${escapeHtml(data.fx.source)} exchange rates (${escapeHtml(data.fx.updated_at)}), for comparison only; prices not updated for more than ${data.stale_days} days are not ranked. <a href="/about">About the data</a></p>`,
  homeLowest: (region: string, price: string, converted: string) => `: lowest in ${region}, ${price}, about ${converted}`,
  noComparable: ": no comparable price yet",
  tiersHeading: "Same-tier comparison",
  byRegion: '<p><a href="/regions">Browse by region</a></p>',
  aboutTitle: "About the data",
  aboutLast: (at: string) =>
    `<p>Last collected: ${at}. <a href="/data-health">Data health</a> lists missing, unverified and failed prices by region.</p>`,
  otherLowest: (region: string, converted: string) => `: lowest in ${region}, about ${converted}`,
  planHeading: (plan: string) => `${plan} App Store prices by region`,
  appHeading: (app: string) => `${app} App Store subscription prices by region`,
  otherPlans: (app: string) => `Other ${app} plans`,
  unavailable: (names: string) => `<p>Not offered in: ${names}.</p>`,
  sideBySide: (region: string, period: string) => `${region} · ${period} prices side by side`,
  tierCaption: (tier: string, period: string, region: string) =>
    `${period} ${tier} plans in the ${region} App Store (cheapest app first)`,
  tierHead: "<th>Plan</th><th>List price</th><th>In USD</th><th>In CNY</th><th>Global rank</th><th>Collected</th>",
  rank: (rank: number, total: number) => `${rank} of ${total}`,
  withoutTier: (apps: string[], tier: string, period: string) => `<p>${apps.join(", ")} ${apps.length > 1 ? "have" : "has"} no ${period} ${tier} plan.</p>`,
  noComparableCell: "No comparable App Store price yet",
  tierTitle: (tier: string) => `${tier} AI subscriptions side by side`,
  cheapestHeading: "Cheapest region of each plan",
  cheapestHead: "<th>Plan</th><th>Cheapest region</th><th>List price</th><th>In USD</th><th>In CNY</th><th>vs US</th><th>Collected</th>",
  tierCrumb: (tier: string) => `${tier} comparison`,
  regionsItem: (currency: string, plans: number) => ` (${currency}, ${plans} plans with a price)`,
  overall: "Which region is cheapest overall?",
  overallText: (items: string) => `<p>By the middle difference from the US over every comparable plan, the cheapest are ${items}. A single plan can be cheaper elsewhere.</p>`,
  regionsTitle: "App Store prices by region",
  regionsCrumb: "By region",
  notOffered: (region: string, app: string) => `The ${region} App Store does not offer ${app}.`,
  regionNoPrice: "No comparable price yet",
  regionHead: "<th>Plan</th><th>List price</th><th>In USD</th><th>vs US</th><th>Rank (cheapest first)</th>",
  regionTax: (region: string, note: string, range: string | null, source: string) =>
    `<p>App Store list prices in ${region} exclude tax: ${note}. ${range ? `An estimated range with tax is shown from ${range}, for reference only.` : "Rates vary, so this site does not estimate the price with tax."} <a href="${source}" rel="noreferrer">Tax rate source</a></p>`,
  regionTitle: (region: string) => `AI subscription prices in the ${region} App Store`,
  payment: (text: string, source: string) =>
    `<p>${text} <a href="${source}" rel="noreferrer">Apple's list</a> · <a href="/guide">How to buy</a></p>`,
  buying: (text: string) => `<p>${text} <a href="/guide">How to buy</a></p>`,
  allRegions: '<p><a href="/regions">All regions</a></p>',
  notFound: `<h1>Page not found</h1><p>No such app, plan, tier or region. <a href="/">Back to the home page</a></p>`,
  feedTitle: `${SITE_NAME_EN} · App Store price changes`,
};
const TEXT: Dict<typeof zh> = { zh, en };
export const feedTitle = (lang: Lang) => TEXT[lang].feedTitle;

/** Converted amounts in table order: CNY then USD in Chinese, USD then CNY in English. */
const converted = (p: { cny: number; usd: number }, lang: Lang, extra = "") =>
  lang === "en" ? `<td>${dollars(p.usd)}${extra}</td><td>${yuan(p.cny)}</td>` : `<td>${yuan(p.cny)}${extra}</td><td>${dollars(p.usd)}</td>`;

/** Prices too old to compare, in region order: the local price and when it was read, nothing else. */
function lastPricesHtml(board: PlanBoard, lang: Lang) {
  const rows = board.excluded
    .filter((e) => e.last_price && e.observed_at)
    .map(
      (e) =>
        `<tr><th scope="row"><a href="/regions/${e.code}">${escapeHtml(e.name)}</a></th><td>${escapeHtml(e.last_price!)}</td><td>${time(e.observed_at!, lang)}</td></tr>`,
    )
    .join("");
  const t = TEXT[lang];
  return rows ? `<table><caption>${t.lastPrices}</caption><thead><tr>${t.lastHead}</tr></thead><tbody>${rows}</tbody></table>` : "";
}

function boardTable(board: PlanBoard, lang: Lang) {
  const t = TEXT[lang];
  if (!board.prices.length) return t.noPrices + lastPricesHtml(board, lang);
  const yearly = board.monthly !== null;
  const rows = board.prices
    .map(
      (p) =>
        `<tr><td>${p.rank}</td><th scope="row"><a href="/regions/${p.code}">${escapeHtml(p.name)}</a></th><td>${escapeHtml(p.display_price)}${p.tax ? exclTax(lang) : ""}</td>${converted(p, lang, p.tax ? `<br><small>${escapeHtml(taxLine(lang === "en" ? p.usd : p.cny, p.tax, lang === "en" ? "USD" : "CNY", lang))}</small>` : "")}<td>${delta(p.vs_us)}</td>${yearly ? `<td>${p.vs_monthly === null ? "" : yearlySaving(p.vs_monthly, lang)}</td>` : ""}<td>${p.mark === "lowest" ? t.lowest : p.mark === "highest" ? t.highest : ""}</td><td>${time(p.observed_at, lang)}</td></tr>`,
    )
    .join("");
  const note = board.monthly ? t.yearlyNote(escapeHtml(planName(board.monthly, lang))) : "";
  const untaxed = board.prices.filter((p) => p.tax).map((p) => escapeHtml(p.name));
  const taxNote = untaxed.length ? t.untaxed(untaxed) : "";
  return `${taxNote}<table><caption>${escapeHtml(t.boardCaption(planName(board.plan, lang)))}</caption><thead><tr>${t.boardHead(yearly)}</tr></thead><tbody>${rows}</tbody></table>${note}`;
}

const HISTORY_SLOT = "<!--price-history-->";

/** Recorded price changes of one plan, newest first. */
function historyHtml(history: PriceHistoryResponse, lang: Lang) {
  const t = TEXT[lang];
  const title = `<h2>${escapeHtml(t.historyTitle(planName(history.plan, lang)))}</h2>`;
  if (!history.changes.length)
    return `${title}<p>${history.since ? t.noChangesSince(formatTime(history.since, lang)) : t.noRecords}</p>`;
  const rows = history.changes
    .slice(0, 20)
    .map(
      (c) =>
        `<tr><td>${time(c.at, lang)}</td><th scope="row"><a href="/regions/${c.code}">${escapeHtml(c.name)}</a></th><td>${escapeHtml(c.from.display_price)}</td><td>${escapeHtml(c.to.display_price)}</td><td>${signedPercent(c.pct)}</td></tr>`,
    )
    .join("");
  return `${title}<table><thead><tr>${t.historyHead}</tr></thead><tbody>${rows}</tbody></table>`;
}

const CHANGES_SLOT = "<!--price-changes-->";
const CHANGES_HTML_ITEMS = 50;

/** Recorded price changes of every app and plan, newest first. */
function changesHtml(feed: ChangesResponse, lang: Lang) {
  const t = TEXT[lang];
  if (!feed.changes.length)
    return `<p>${feed.since ? t.noChangesSince(formatTime(feed.since, lang)) : t.noRecords}</p>`;
  const rows = feed.changes
    .slice(0, CHANGES_HTML_ITEMS)
    .map(
      (c) =>
        `<tr><td>${time(c.at, lang)}</td><th scope="row"><a href="/apps/${c.app.id}/${c.plan.id}">${escapeHtml(planName(c.plan, lang))}</a></th><td><a href="/regions/${c.code}">${escapeHtml(c.name)}</a></td><td>${escapeHtml(c.from.display_price)}</td><td>${escapeHtml(c.to.display_price)}</td><td>${signedPercent(c.pct)}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr>${t.changesHead}</tr></thead><tbody>${rows}</tbody></table>`;
}

function changesPage(origin: string, lang: Lang): Page {
  const t = TEXT[lang];
  const meta = changesMeta(lang);
  return {
    ...meta,
    content: `<h1>${t.changesTitle}</h1><p>${escapeHtml(meta.description)}</p>${CHANGES_SLOT}${t.changesFoot}`,
    initial: {},
    missing: false,
    changes: true,
    jsonLd: [breadcrumbLd(origin, [{ name: t.changesCrumb, path: "/changes" }], lang)],
  };
}

/** The home page's answer: monthly plans worth buying in another region, against the US. */
function verdictHtml(list: AppsResponse, lang: Lang) {
  const rows = homeVerdicts(list);
  if (!rows.length) return "";
  const { title, intro } = homeVerdictText(rows, lang);
  const items = rows
    .filter((r) => r.verdict.worth === "worth")
    .map(
      (r) =>
        `<li><a href="/apps/${r.app.id}/${r.plan.id}">${escapeHtml(planName(r.plan, lang))}</a>${lang === "en" ? ": " : "："}${escapeHtml(verdictText(r.verdict, { base: usName(lang), lowest: r.lowest.name }, r.plan.period, mainCurrency(lang), lang))}</li>`,
    )
    .join("");
  return `<h2>${escapeHtml(title)}</h2><p>${escapeHtml(intro)}</p>${items ? `<ul>${items}</ul>` : ""}`;
}
const usName = (lang: Lang) => (lang === "en" ? "United States" : "美国");

/** One plan's verdict against the US price. */
function planVerdictHtml(board: PlanBoard, lang: Lang) {
  const v = verdict(board.us, board.lowest, board.plan.period);
  if (!v || !board.lowest) return "";
  const names = { base: usName(lang), lowest: board.lowest.name };
  return `<p><strong>${escapeHtml(WORTH_LABELS[lang][v.worth])}</strong>${lang === "en" ? ": " : "："}${escapeHtml(`${verdictText(v, names, board.plan.period, mainCurrency(lang), lang)}${lang === "en" ? " " : ""}${verdictCaveat(v, names, lang)}`)}</p>${v.worth === "worth" || v.worth === "maybe" ? TEXT[lang].buying(escapeHtml(giftCardText(board, lang))) : ""}`;
}

function homePage(data: Snapshot, now: number, origin: string, lang: Lang): Page {
  const t = TEXT[lang];
  const list = appsResponse(data, now);
  const cards = list.apps
    .map((app) => {
      const plans = app.plans
        .map(
          (p) =>
            `<li><a href="/apps/${app.id}/${p.id}">${escapeHtml(planName(p, lang))}</a>${p.lowest ? escapeHtml(t.homeLowest(p.lowest.name, p.lowest.display_price, approx(p.lowest, lang))) : t.noComparable}</li>`,
        )
        .join("");
      return `<section><h2><a href="/apps/${app.id}">${escapeHtml(app.name)}</a></h2>${app.featured ? `<p>${escapeHtml(boardSummary(app.featured, lang))}</p>` : ""}<ul>${plans}</ul></section>`;
    })
    .join("");
  const meta = homeMeta(list, lang);
  return {
    ...meta,
    content: `<h1>${escapeHtml(meta.title.split(" · ")[0])}</h1><p>${escapeHtml(meta.description)}</p>${verdictHtml(list, lang)}${cards}<h2>${t.tiersHeading}</h2><ul>${TIERS.map((tier) => `<li><a href="/tiers/${tier.id}">${escapeHtml(tierLabel(tier, lang))}</a>${lang === "en" ? ": " : "："}${escapeHtml(tierSummary(tier, lang))}</li>`).join("")}</ul>${t.notes(list)}${t.byRegion}`,
    // The region picker and region links need the region list on first paint.
    initial: { "/api/apps": list, "/api/regions": regionsResponse(data, now) },
    missing: false,
    jsonLd: homeLd(origin, list, lang),
  };
}

function aboutPage(data: Snapshot, origin: string, lang: Lang): Page {
  const t = TEXT[lang];
  return {
    jsonLd: [aboutLd(origin, lang), breadcrumbLd(origin, [{ name: t.aboutTitle, path: "/about" }], lang)],
    ...aboutMeta(lang),
    content: `<h1>${t.aboutTitle}</h1>${DATA_NOTES_I18N[lang].map(([h, p]) => `<h2>${escapeHtml(h)}</h2><p>${escapeHtml(p)}</p>`).join("")}${t.aboutLast(escapeHtml(formatTime(data.collected_at, lang)))}`,
    initial: {},
    missing: false,
  };
}

function appPage(
  data: Snapshot,
  appId: string,
  planId: string | undefined,
  now: number,
  origin: string,
  lang: Lang,
): Page | null {
  const t = TEXT[lang];
  const detail = appDetail(data, appId, now);
  if (!detail) return null;
  const board = selectedBoard(detail, planId);
  if (planId && !board) return null;
  const meta = appMeta(detail, planId, lang);
  const initial = { [`/api/apps/${appId}`]: detail };
  const crumbs: Crumb[] = [{ name: detail.app.name, path: `/apps/${appId}` }];
  if (planId && board) crumbs.push({ name: planName(board.plan, lang), path: `/apps/${appId}/${planId}` });
  if (!board)
    return {
      ...meta,
      content: `<h1>${escapeHtml(detail.app.name)}</h1>`,
      initial,
      missing: false,
      jsonLd: [breadcrumbLd(origin, crumbs, lang)],
    };
  const others = detail.plans
    .filter((b) => b.plan.id !== board.plan.id)
    .map(
      (b) =>
        `<li><a href="/apps/${appId}/${b.plan.id}">${escapeHtml(planName(b.plan, lang))}</a>${b.lowest ? escapeHtml(t.otherLowest(b.lowest.name, approx(b.lowest, lang))) : ""}</li>`,
    )
    .join("");
  const unavailable = listJoin(detail.unavailable.map((r) => escapeHtml(r.name)), lang);
  const heading = planId ? t.planHeading(planName(board.plan, lang)) : t.appHeading(detail.app.name);
  return {
    ...meta,
    content: `<h1>${escapeHtml(heading)}</h1><p>${escapeHtml(meta.description)}</p>${planVerdictHtml(board, lang)}${boardTable(board, lang)}${HISTORY_SLOT}${others ? `<h2>${escapeHtml(t.otherPlans(detail.app.name))}</h2><ul>${others}</ul>` : ""}${unavailable ? t.unavailable(unavailable) : ""}${t.notes(detail)}${t.byRegion}`,
    initial,
    missing: false,
    history: { app: appId, plan: board.plan.id },
    jsonLd: [
      breadcrumbLd(origin, crumbs, lang),
      // An app without a single offer is not valid structured data.
      ...(board.prices.length ? [appLd(origin, detail, board, crumbs[crumbs.length - 1].path, lang)] : []),
    ],
  };
}

/** Server text shows the US side by side; the browser remembers the reader's region. */
const TIER_REGION = "us";

function tierPage(data: Snapshot, id: string, now: number, origin: string, lang: Lang): Page | null {
  const t = TEXT[lang];
  const res = tierResponse(data, id, now);
  if (!res) return null;
  const meta = tierMeta(res, lang);
  const tierName = tierLabel(res.tier, lang);
  const region = res.regions.find((r) => r.code === TIER_REGION) ?? res.regions[0];
  const others = TIERS.map((tier) =>
    tier.id === id ? `<b>${escapeHtml(tierLabel(tier, lang))}</b>` : `<a href="/tiers/${tier.id}">${escapeHtml(tierLabel(tier, lang))}</a>`,
  ).join(" · ");
  const sideBySide = (["month", "year"] as const)
    .map((period: Period) => {
      const periodName = PERIOD_LABELS[lang][period];
      const rows = region ? tierRegion(res, period, region.code) : [];
      const body = rows
        .flatMap(({ app, cells }) =>
          cells.map(({ plan, price, reason, total }) =>
            price
              ? `<tr><th scope="row"><a href="/apps/${app.id}/${plan.id}">${escapeHtml(planName(plan, lang))}</a></th><td>${escapeHtml(price.display_price)}${price.tax ? exclTax(lang) : ""}</td>${converted(price, lang)}<td>${t.rank(price.rank, total)}</td><td>${time(price.observed_at, lang)}</td></tr>`
              : `<tr><th scope="row"><a href="/apps/${app.id}/${plan.id}">${escapeHtml(planName(plan, lang))}</a></th><td colspan="5">${escapeHtml(REASON_NAMES_I18N[lang][reason ?? "unchecked"])}</td></tr>`,
          ),
        )
        .join("");
      const without = rows.filter((r) => !r.cells.length).map((r) => escapeHtml(r.app.name));
      if (!body) return "";
      return `<h2>${escapeHtml(t.sideBySide(region!.name, lang === "en" ? periodName[0].toUpperCase() + periodName.slice(1) : periodName))}</h2><table><caption>${escapeHtml(t.tierCaption(tierName, lang === "en" ? periodName[0].toUpperCase() + periodName.slice(1) : periodName, region!.name))}</caption><thead><tr>${t.tierHead}</tr></thead><tbody>${body}</tbody></table>${without.length ? t.withoutTier(without, escapeHtml(tierName), periodName) : ""}`;
    })
    .join("");
  const cheapest = res.apps
    .flatMap(({ app, plans }) => plans.map((board) => ({ app, board })))
    .map(
      ({ app, board }) =>
        `<tr><th scope="row"><a href="/apps/${app.id}/${board.plan.id}">${escapeHtml(planName(board.plan, lang))}</a></th>${
          board.lowest
            ? `<td><a href="/regions/${board.lowest.code}">${escapeHtml(board.lowest.name)}</a></td><td>${escapeHtml(board.lowest.display_price)}${board.lowest.tax ? exclTax(lang) : ""}</td>${converted(board.lowest, lang)}<td>${delta(board.lowest.vs_us)}</td><td>${time(board.lowest.observed_at, lang)}</td>`
            : `<td colspan="6">${t.noComparableCell}</td>`
        }</tr>`,
    )
    .join("");
  return {
    ...meta,
    content: `<h1>${escapeHtml(t.tierTitle(tierName))}</h1><p>${escapeHtml(meta.description)}</p><p>${others}</p>${sideBySide}<h2>${t.cheapestHeading}</h2><table><thead><tr>${t.cheapestHead}</tr></thead><tbody>${cheapest}</tbody></table>${t.notes(res)}${t.byRegion}`,
    initial: { [`/api/tiers/${id}`]: res },
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.tierCrumb(tierName), path: `/tiers/${id}` }], lang)],
  };
}

function regionsPage(data: Snapshot, now: number, origin: string, lang: Lang): Page {
  const t = TEXT[lang];
  const list = regionsResponse(data, now);
  const link = (r: (typeof list.regions)[number]) =>
    `<li><a href="/regions/${r.code}">${escapeHtml(r.name)}</a>${escapeHtml(t.regionsItem(r.currency, r.plans))}</li>`;
  const areaNames = lang === "en" ? AREA_NAMES_EN : AREA_NAMES;
  const groups = Object.entries(areaNames)
    .map(([area, label]) => {
      const items = list.regions.filter((r) => r.area === area);
      return items.length ? `<h2>${label}</h2><ul>${items.map(link).join("")}</ul>` : "";
    })
    .join("");
  const other = list.regions.filter((r) => !r.area);
  const top = regionsByPrice(list).slice(0, 5);
  const overall = top.length
    ? `<h2>${t.overall}</h2>${t.overallText(listJoin(top.map((r) => `<a href="/regions/${r.code}">${escapeHtml(r.name)}</a>${lang === "en" ? ` (${signedPercent(r.vs_us!)})` : `（${signedPercent(r.vs_us!)}）`}`), lang))}`
    : "";
  const meta = regionsMeta(list, lang);
  return {
    ...meta,
    content: `<h1>${t.regionsTitle}</h1><p>${escapeHtml(meta.description)}</p>${overall}${groups}${other.length ? `<ul>${other.map(link).join("")}</ul>` : ""}${t.notes(list)}`,
    initial: { "/api/regions": list },
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.regionsCrumb, path: "/regions" }], lang)],
  };
}

function regionPage(data: Snapshot, code: string, now: number, origin: string, lang: Lang): Page | null {
  const t = TEXT[lang];
  // Tax notes come from config, not the snapshot, so the response itself is translated.
  const detail = localize(regionDetail(data, code, now), lang);
  if (!detail) return null;
  const region = detail.region;
  const sections = detail.apps
    .map(({ app, status, plans }) => {
      if (status === "unavailable")
        return `<h2>${escapeHtml(app.name)}</h2><p>${escapeHtml(t.notOffered(region.name, app.name))}</p>`;
      const rows = plans
        .map(({ plan, price, total }) =>
          price
            ? `<tr><th scope="row">${escapeHtml(planName(plan, lang))}${price.vs_monthly === null ? "" : lang === "en" ? ` (${yearlySaving(price.vs_monthly, lang)})` : `（${yearlySaving(price.vs_monthly)}）`}</th><td>${escapeHtml(price.display_price)}</td><td>${lang === "en" ? dollars(price.usd) : yuan(price.cny)}</td><td>${delta(price.vs_us)}</td><td>${t.rank(price.rank, total)}</td></tr>`
            : `<tr><th scope="row">${escapeHtml(planName(plan, lang))}</th><td colspan="4">${t.regionNoPrice}</td></tr>`,
        )
        .join("");
      return `<h2><a href="/apps/${app.id}">${escapeHtml(app.name)}</a></h2><table><thead><tr>${t.regionHead}</tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join("");
  const meta = regionMeta(detail, lang);
  const tax = region.tax
    ? t.regionTax(escapeHtml(region.name), escapeHtml(region.tax.note), taxRange(region.tax), escapeHtml(region.tax.source))
    : "";
  return {
    ...meta,
    content: `<h1>${escapeHtml(t.regionTitle(region.name))}</h1><p>${escapeHtml(meta.description)}</p>${tax}${t.payment(escapeHtml(paymentText(code, region.name, lang)), PAYMENT_SOURCE[lang])}${sections}${t.notes(detail)}${t.allRegions}`,
    initial: { [`/api/regions/${code}`]: detail },
    missing: false,
    jsonLd: [
      breadcrumbLd(origin, [
        { name: t.regionsCrumb, path: "/regions" },
        { name: region.name, path: `/regions/${code}` },
      ], lang),
    ],
  };
}

/**
 * One page in one language. `path` has no language prefix; an English page is
 * built from the snapshot with English names, so callers pass `localize(data, "en")`.
 */
export function buildPage(
  data: Snapshot,
  path: string,
  now: number,
  origin: string,
  search = new URLSearchParams(),
  lang: Lang = "zh",
  /** The snapshot before `localize`, for responses ordered by Chinese names. */
  original: Snapshot = data,
): Page {
  const parts = path.split("/").filter(Boolean);
  const page =
    parts.length === 0
      ? homePage(data, now, origin, lang)
      : parts[0] === "about"
        ? aboutPage(data, origin, lang)
        : parts[0] === "guide"
          ? guidePage(origin, lang)
        : parts[0] === "changes"
          ? changesPage(origin, lang)
          : parts[0] === "data-health"
            ? healthPage(data, now, origin, lang, original)
          : parts[0] === "map"
            ? mapPage(data, parts[1], parts[2], now, origin, lang)
          : parts[0] === "planner"
            ? plannerPage(data, search, now, origin, lang)
          : parts[0] === "developers"
            ? developersPage(data, now, origin, lang)
          : parts[0] === "tiers"
            ? tierPage(data, parts[1], now, origin, lang)
          : parts[0] === "apps"
            ? appPage(data, parts[1], parts[2], now, origin, lang)
            : parts.length === 1
              ? regionsPage(data, now, origin, lang)
              : regionPage(data, parts[1], now, origin, lang);
  return (
    page ?? {
      ...notFoundMeta(lang),
      content: TEXT[lang].notFound,
      initial: {},
      missing: true,
      jsonLd: [],
    }
  );
}

/** Former category pages of the same apps. */
const LEGACY_APPS: Record<string, string> = {
  gpt: "chatgpt",
  claude: "claude",
  gemini: "gemini",
  grok: "grok",
  perplexity: "perplexity",
};
/** Pages of the former shop comparison; they now lead to the home page. */
const LEGACY_SHOP = /^\/(?:c|sku|shops?|official)(?:\/|$)|^\/(?:search|favorites|submit|sponsors|admin)(?:\/|$)/;

/** Former URLs move permanently: official prices and app categories to the app pages, the rest home. */
export function legacyRedirect(url: URL) {
  if (url.pathname === "/en") return new URL(`/en/${url.search}`, url);
  if (url.pathname === "/tiers") return new URL(`/tiers/${DEFAULT_TIER}`, url);
  if (url.pathname === "/en/tiers") return new URL(`/en/tiers/${DEFAULT_TIER}`, url);
  const official = /^\/official\/([a-z0-9-]{1,40})$/.exec(url.pathname);
  if (official) return new URL(`/apps/${official[1]}`, url);
  const category = /^\/c\/([a-z0-9-]{1,40})$/.exec(url.pathname);
  if (category && LEGACY_APPS[category[1]]) return new URL(`/apps/${LEGACY_APPS[category[1]]}`, url);
  return LEGACY_SHOP.test(url.pathname) ? new URL("/", url) : null;
}

/** Share image of the page, for Open Graph and X (Twitter) cards. */
function ogTags(image: string, alt: string, page: PageMeta) {
  const src = escapeHtml(image);
  return `<meta property="og:image" content="${src}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${OG_WIDTH}"><meta property="og:image:height" content="${OG_HEIGHT}"><meta property="og:image:alt" content="${escapeHtml(alt)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(page.title)}"><meta name="twitter:description" content="${escapeHtml(page.description)}"><meta name="twitter:image" content="${src}"><meta name="twitter:image:alt" content="${escapeHtml(alt)}">`;
}

/** `<link rel="alternate" hreflang>` for both languages; x-default is the Chinese page. */
export function hreflangTags(origin: string, path: string) {
  const links = LANGS.map(
    (lang) => `<link rel="alternate" hreflang="${HTML_LANG[lang]}" href="${escapeHtml(origin + localePath(lang, path))}">`,
  );
  return `${links.join("")}<link rel="alternate" hreflang="x-default" href="${escapeHtml(origin + path)}">`;
}

export async function renderAppStore(request: Request, env: Env) {
  const url = new URL(request.url);
  const { lang, path } = splitLang(url.pathname);
  const asset = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
  const headers = new Headers(asset.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("Content-Type", "text/html; charset=utf-8");
  const publicSite = env.PUBLIC_SITE === "true";
  const snapshot = await loadSnapshot(env);
  const data = localize(snapshot, lang);
  const origin = siteOrigin(url.origin);
  const now = snapshotNow(snapshot);
  const page = buildPage(data, path, now, origin, url.searchParams, lang, snapshot);
  if (page.history) {
    const history = await readHistory(env, data, page.history.app, page.history.plan);
    if (history) page.initial[`/api/apps/${history.app}/${history.plan.id}/history`] = history;
    page.content = page.content.replace(HISTORY_SLOT, history ? historyHtml(history, lang) : "");
  }
  if (page.changes) {
    const feed = await readChanges(env, data);
    page.initial["/api/changes"] = feed;
    page.content = page.content.replace(CHANGES_SLOT, changesHtml(feed, lang));
  }
  // Responses carry a few texts from config (tier names, tax notes, health reasons) that the snapshot does not.
  const initial = localize(page.initial, lang);
  const notice = page.missing ? null : staleNotice(appsResponse(data, now), path, lang);
  const content = localizeLinks(lang, (notice ? `<p><strong>${escapeHtml(notice)}</strong></p>` : "") + page.content);
  const canonical = origin + url.pathname;
  // Share images are drawn once per page, in Chinese, and reused by the English page.
  const og = page.missing ? null : ogCard(snapshot, path, now);
  // A demo instance shows fictitious shops and must never be indexed.
  const robots = !publicSite || DEMO_MODE || page.missing ? "noindex, nofollow" : "index, follow";
  const feed = origin + localePath(lang, FEED_PATH);
  const tags = `<meta name="description" content="${escapeHtml(page.description)}"><link rel="canonical" href="${escapeHtml(canonical)}">${page.missing ? "" : hreflangTags(origin, path)}<meta property="og:title" content="${escapeHtml(page.title)}"><meta property="og:description" content="${escapeHtml(page.description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:type" content="website"><meta property="og:locale" content="${lang === "en" ? "en_US" : "zh_CN"}"><meta property="og:site_name" content="${escapeHtml(siteName(lang))}">${og ? ogTags(origin + ogImagePath(path, og), og.alt, page) : ""}<meta name="robots" content="${robots}"><link rel="alternate" type="application/rss+xml" title="${escapeHtml(feedTitle(lang))}" href="${escapeHtml(feed)}">${page.jsonLd
    .map((item) => `<script type="application/ld+json">${safeJson(item)}</script>`)
    .join("")}`;
  const html = new HTMLRewriter()
    .on("html", { element: (el) => void el.setAttribute("lang", HTML_LANG[lang]) })
    // The boot shell shown until the app mounts is one file for both languages.
    .on(".boot-shell .brand-wordmark", { element: (el) => void el.setInnerContent(siteName(lang)) })
    .on("title", { element: (el) => void el.setInnerContent(page.title) })
    .on('meta[name="description"],meta[name="robots"],meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"],link[rel="alternate"][type="application/rss+xml"],link[rel="alternate"][hreflang]', {
      element: (el) => void el.remove(),
    })
    .on("head", { element: (el) => void el.append(tags, { html: true }) })
    .on("#root", {
      element: (el) => void el.append(`<div class="ssr-fallback"><main>${content}</main></div>`, { html: true }),
    })
    .on("body", {
      element: (el) =>
        void el.append(`<script type="application/json" id="initial-data">${safeJson(initial)}</script>`, { html: true }),
    })
    .transform(asset);
  if (publicSite) headers.set("Cache-Control", "public, max-age=300");
  else {
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (page.missing) headers.set("X-Robots-Tag", "noindex");
  return new Response(request.method === "HEAD" ? null : html.body, {
    status: page.missing ? 404 : 200,
    headers,
  });
}
