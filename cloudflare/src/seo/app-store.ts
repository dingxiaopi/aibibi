/**
 * Server-rendered App Store price pages. The text is for crawlers and the first
 * paint; the same API responses are embedded as initial data for the browser.
 * Independent of the shop catalog.
 */
import {
  AREA_NAMES,
  appDetail,
  appsResponse,
  regionDetail,
  regionsResponse,
  type PlanBoard,
  type Snapshot,
  type SnapshotMeta,
} from "../../shared/app-prices";
import {
  DATA_NOTES,
  REASON_NAMES,
  aboutMeta,
  appMeta,
  changesMeta,
  beijingTime,
  boardSummary,
  dollars,
  homeMeta,
  notFoundMeta,
  planName,
  regionMeta,
  regionsMeta,
  selectedBoard,
  signedPercent,
  taxLine,
  taxRange,
  tierMeta,
  yearlySaving,
  yuan,
  type PageMeta,
} from "../../shared/app-store-meta";
import { DEFAULT_TIER, TIERS, tierRegion, tierResponse, type Period } from "../../shared/plan-tiers";
import { DEMO_MODE, SITE_NAME, siteOrigin } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { readChanges, readHistory } from "../price-history";
import type { ChangesResponse, PriceHistoryResponse } from "../../shared/price-history";
import { escapeHtml, safeJson } from "./content";
import { developersPage } from "./developers";
import { aboutLd, appLd, breadcrumbLd, FEED_PATH, homeLd, type Crumb } from "./structured-data";
import { healthPage } from "./data-health";
import { ogCard, ogImagePath, OG_HEIGHT, OG_WIDTH } from "../../shared/og-card";
import { mapPage } from "./price-map";
import { plannerPage } from "./planner";

const SEGMENT = "[a-z0-9-]{1,40}";
const PAGE = new RegExp(`^/(?:|about|changes|data-health|developers|planner|map(?:/${SEGMENT}(?:/${SEGMENT})?)?|tiers/${SEGMENT}|apps/${SEGMENT}(?:/${SEGMENT})?|regions(?:/${SEGMENT})?)$`);

export const appStorePage = (path: string) => PAGE.test(path);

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

function boardTable(board: PlanBoard) {
  if (!board.prices.length) return "<p>暂无可比较的 App Store 价格。</p>";
  const yearly = board.monthly !== null;
  const rows = board.prices
    .map(
      (p) =>
        `<tr><td>${p.rank}</td><th scope="row"><a href="/regions/${p.code}">${escapeHtml(p.name)}</a></th><td>${escapeHtml(p.display_price)}${p.tax ? "（不含税）" : ""}</td><td>${yuan(p.cny)}${p.tax ? `<br><small>${escapeHtml(taxLine(p.cny, p.tax, "CNY"))}</small>` : ""}</td><td>${dollars(p.usd)}</td><td>${delta(p.vs_us)}</td>${yearly ? `<td>${p.vs_monthly === null ? "" : yearlySaving(p.vs_monthly)}</td>` : ""}<td>${p.mark === "lowest" ? "最低" : p.mark === "highest" ? "最高" : ""}</td><td><time datetime="${escapeHtml(p.observed_at)}">${beijingTime(p.observed_at)}</time></td></tr>`,
    )
    .join("");
  const note = board.monthly
    ? `<p>年付与月付的对比使用同一地区的本币标价：年付 ÷（${escapeHtml(planName(board.monthly))} × 12）。</p>`
    : "";
  const untaxed = board.prices.filter((p) => p.tax).map((p) => p.name);
  const taxNote = untaxed.length
    ? `<p>${escapeHtml(untaxed.join("、"))}的 App Store 标价不含税，结账时另加税；排行按标价计算。</p>`
    : "";
  return `${taxNote}<table><caption>${escapeHtml(planName(board.plan))} · App Store 各地区价格（按人民币折算从低到高）</caption><thead><tr><th>排名</th><th>地区</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th>${yearly ? "<th>年付对比月付</th>" : ""}<th>状态</th><th>采集时间</th></tr></thead><tbody>${rows}</tbody></table>${note}`;
}

const HISTORY_SLOT = "<!--price-history-->";

/** Recorded price changes of one plan, newest first. */
function historyHtml(history: PriceHistoryResponse) {
  const title = `<h2>${escapeHtml(planName(history.plan))} 调价记录</h2>`;
  if (!history.changes.length)
    return `${title}<p>${history.since ? `自 ${beijingTime(history.since)} 开始记录，各地区价格还没有变化。` : "还没有价格记录。"}</p>`;
  const rows = history.changes
    .slice(0, 20)
    .map(
      (c) =>
        `<tr><td><time datetime="${escapeHtml(c.at)}">${beijingTime(c.at)}</time></td><th scope="row"><a href="/regions/${c.code}">${escapeHtml(c.name)}</a></th><td>${escapeHtml(c.from.display_price)}</td><td>${escapeHtml(c.to.display_price)}</td><td>${signedPercent(c.pct)}</td></tr>`,
    )
    .join("");
  return `${title}<table><thead><tr><th>时间</th><th>地区</th><th>原价</th><th>新价</th><th>变化</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const CHANGES_SLOT = "<!--price-changes-->";
const CHANGES_HTML_ITEMS = 50;

/** Recorded price changes of every app and plan, newest first. */
function changesHtml(feed: ChangesResponse) {
  if (!feed.changes.length)
    return `<p>${feed.since ? `自 ${beijingTime(feed.since)} 开始记录，各地区价格还没有变化。` : "还没有价格记录。"}</p>`;
  const rows = feed.changes
    .slice(0, CHANGES_HTML_ITEMS)
    .map(
      (c) =>
        `<tr><td><time datetime="${escapeHtml(c.at)}">${beijingTime(c.at)}</time></td><th scope="row"><a href="/apps/${c.app.id}/${c.plan.id}">${escapeHtml(planName(c.plan))}</a></th><td><a href="/regions/${c.code}">${escapeHtml(c.name)}</a></td><td>${escapeHtml(c.from.display_price)}</td><td>${escapeHtml(c.to.display_price)}</td><td>${signedPercent(c.pct)}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr><th>时间</th><th>套餐</th><th>地区</th><th>原价</th><th>新价</th><th>变化</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function changesPage(origin: string): Page {
  const meta = changesMeta();
  return {
    ...meta,
    content: `<h1>App Store 价格动态</h1><p>${escapeHtml(meta.description)}</p>${CHANGES_SLOT}<p>涨跌按本币标价计算，不受汇率影响。<a href="${FEED_PATH}">RSS 订阅</a> · <a href="/about">数据说明</a></p>`,
    initial: {},
    missing: false,
    changes: true,
    jsonLd: [breadcrumbLd(origin, [{ name: "价格动态", path: "/changes" }])],
  };
}

const notes = (data: SnapshotMeta) =>
  `<p>人民币与美元折算使用 ${escapeHtml(data.fx.source)} 汇率（${escapeHtml(data.fx.updated_at)}），仅作比较；超过 ${data.stale_days} 天未更新的价格不参与排行。<a href="/about">数据说明</a></p>`;

function homePage(data: Snapshot, now: number, origin: string): Page {
  const list = appsResponse(data, now);
  const cards = list.apps
    .map((app) => {
      const plans = app.plans
        .map((p) => `<li><a href="/apps/${app.id}/${p.id}">${escapeHtml(planName(p))}</a>${p.lowest ? `：最低${escapeHtml(p.lowest.name)} ${escapeHtml(p.lowest.display_price)}，约 ${yuan(p.lowest.cny)}` : "：暂无可比价格"}</li>`)
        .join("");
      return `<section><h2><a href="/apps/${app.id}">${escapeHtml(app.name)}</a></h2>${app.featured ? `<p>${escapeHtml(boardSummary(app.featured))}</p>` : ""}<ul>${plans}</ul></section>`;
    })
    .join("");
  const meta = homeMeta(list);
  return {
    ...meta,
    content: `<h1>${escapeHtml(meta.title.split(" · ")[0])}</h1><p>${escapeHtml(meta.description)}</p>${cards}<h2>同档横向对比</h2><ul>${TIERS.map((t) => `<li><a href="/tiers/${t.id}">${escapeHtml(t.name)}档</a>：${escapeHtml(t.summary)}</li>`).join("")}</ul>${notes(list)}<p><a href="/regions">按地区查看</a></p>`,
    initial: { "/api/apps": list },
    missing: false,
    jsonLd: homeLd(origin, list),
  };
}

function aboutPage(data: Snapshot, origin: string): Page {
  return {
    jsonLd: [aboutLd(), breadcrumbLd(origin, [{ name: "数据说明", path: "/about" }])],
    ...aboutMeta(),
    content: `<h1>数据说明</h1>${DATA_NOTES.map(([h, p]) => `<h2>${escapeHtml(h)}</h2><p>${escapeHtml(p)}</p>`).join("")}<p>最近采集：${escapeHtml(beijingTime(data.collected_at))}。<a href="/data-health">数据健康</a>列出各地区的缺价、待核对和采集失败。</p>`,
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
): Page | null {
  const detail = appDetail(data, appId, now);
  if (!detail) return null;
  const board = selectedBoard(detail, planId);
  if (planId && !board) return null;
  const meta = appMeta(detail, planId);
  const initial = { [`/api/apps/${appId}`]: detail };
  const crumbs: Crumb[] = [{ name: detail.app.name, path: `/apps/${appId}` }];
  if (planId && board) crumbs.push({ name: planName(board.plan), path: `/apps/${appId}/${planId}` });
  if (!board)
    return {
      ...meta,
      content: `<h1>${escapeHtml(detail.app.name)}</h1>`,
      initial,
      missing: false,
      jsonLd: [breadcrumbLd(origin, crumbs)],
    };
  const others = detail.plans
    .filter((b) => b.plan.id !== board.plan.id)
    .map((b) => `<li><a href="/apps/${appId}/${b.plan.id}">${escapeHtml(planName(b.plan))}</a>${b.lowest ? `：最低 ${escapeHtml(b.lowest.name)} 约 ${yuan(b.lowest.cny)}` : ""}</li>`)
    .join("");
  const unavailable = detail.unavailable.map((r) => escapeHtml(r.name)).join("、");
  const heading = planId ? `${planName(board.plan)} 各地区 App Store 价格` : `${detail.app.name} 各地区 App Store 订阅价格`;
  return {
    ...meta,
    content: `<h1>${escapeHtml(heading)}</h1><p>${escapeHtml(meta.description)}</p>${boardTable(board)}${HISTORY_SLOT}${others ? `<h2>${escapeHtml(detail.app.name)} 其他套餐</h2><ul>${others}</ul>` : ""}${unavailable ? `<p>未上架地区：${unavailable}。</p>` : ""}${notes(detail)}<p><a href="/regions">按地区查看</a></p>`,
    initial,
    missing: false,
    history: { app: appId, plan: board.plan.id },
    jsonLd: [breadcrumbLd(origin, crumbs), appLd(origin, detail, board, crumbs[crumbs.length - 1].path)],
  };
}

const PERIOD_NAMES: Record<Period, string> = { month: "月付", year: "年付" };
/** Server text shows the US side by side; the browser remembers the reader's region. */
const TIER_REGION = "us";

function tierPage(data: Snapshot, id: string, now: number, origin: string): Page | null {
  const res = tierResponse(data, id, now);
  if (!res) return null;
  const meta = tierMeta(res);
  const region = res.regions.find((r) => r.code === TIER_REGION) ?? res.regions[0];
  const others = TIERS.map((t) =>
    t.id === id ? `<b>${escapeHtml(t.name)}档</b>` : `<a href="/tiers/${t.id}">${escapeHtml(t.name)}档</a>`,
  ).join(" · ");
  const sideBySide = (["month", "year"] as const)
    .map((period) => {
      const rows = region ? tierRegion(res, period, region.code) : [];
      const body = rows
        .flatMap(({ app, cells }) =>
          cells.map(({ plan, price, reason, total }) =>
            price
              ? `<tr><th scope="row"><a href="/apps/${app.id}/${plan.id}">${escapeHtml(planName(plan))}</a></th><td>${escapeHtml(price.display_price)}${price.tax ? "（不含税）" : ""}</td><td>${yuan(price.cny)}</td><td>${dollars(price.usd)}</td><td>第 ${price.rank} / ${total}</td><td><time datetime="${escapeHtml(price.observed_at)}">${beijingTime(price.observed_at)}</time></td></tr>`
              : `<tr><th scope="row"><a href="/apps/${app.id}/${plan.id}">${escapeHtml(planName(plan))}</a></th><td colspan="5">${escapeHtml(REASON_NAMES[reason ?? "unchecked"])}</td></tr>`,
          ),
        )
        .join("");
      const without = rows.filter((r) => !r.cells.length).map((r) => escapeHtml(r.app.name));
      if (!body) return "";
      return `<h2>${escapeHtml(region!.name)} · ${PERIOD_NAMES[period]}并排价格</h2><table><caption>${escapeHtml(res.tier.name)}档${PERIOD_NAMES[period]}套餐在${escapeHtml(region!.name)} App Store 的价格（按各家最低价从低到高）</caption><thead><tr><th>套餐</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>全球排名</th><th>采集时间</th></tr></thead><tbody>${body}</tbody></table>${without.length ? `<p>${without.join("、")}没有${escapeHtml(res.tier.name)}档${PERIOD_NAMES[period]}套餐。</p>` : ""}`;
    })
    .join("");
  const cheapest = res.apps
    .flatMap(({ app, plans }) => plans.map((board) => ({ app, board })))
    .map(
      ({ app, board }) =>
        `<tr><th scope="row"><a href="/apps/${app.id}/${board.plan.id}">${escapeHtml(planName(board.plan))}</a></th>${
          board.lowest
            ? `<td><a href="/regions/${board.lowest.code}">${escapeHtml(board.lowest.name)}</a></td><td>${escapeHtml(board.lowest.display_price)}${board.lowest.tax ? "（不含税）" : ""}</td><td>${yuan(board.lowest.cny)}</td><td>${dollars(board.lowest.usd)}</td><td>${delta(board.lowest.vs_us)}</td><td><time datetime="${escapeHtml(board.lowest.observed_at)}">${beijingTime(board.lowest.observed_at)}</time></td>`
            : `<td colspan="6">暂无可比较的 App Store 价格</td>`
        }</tr>`,
    )
    .join("");
  return {
    ...meta,
    content: `<h1>${escapeHtml(res.tier.name)}档 AI 订阅横向对比</h1><p>${escapeHtml(meta.description)}</p><p>${others}</p>${sideBySide}<h2>每个套餐最便宜的地区</h2><table><thead><tr><th>套餐</th><th>最便宜地区</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th><th>采集时间</th></tr></thead><tbody>${cheapest}</tbody></table>${notes(res)}<p><a href="/regions">按地区查看</a></p>`,
    initial: { [`/api/tiers/${id}`]: res },
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: `${res.tier.name}档对比`, path: `/tiers/${id}` }])],
  };
}

function regionsPage(data: Snapshot, now: number, origin: string): Page {
  const list = regionsResponse(data, now);
  const link = (r: (typeof list.regions)[number]) =>
    `<li><a href="/regions/${r.code}">${escapeHtml(r.name)}</a>（${escapeHtml(r.currency)}，${r.plans} 个套餐有价格）</li>`;
  const groups = Object.entries(AREA_NAMES)
    .map(([area, label]) => {
      const items = list.regions.filter((r) => r.area === area);
      return items.length ? `<h2>${label}</h2><ul>${items.map(link).join("")}</ul>` : "";
    })
    .join("");
  const other = list.regions.filter((r) => !r.area);
  const meta = regionsMeta(list);
  return {
    ...meta,
    content: `<h1>按地区查看 App Store 价格</h1><p>${escapeHtml(meta.description)}</p>${groups}${other.length ? `<ul>${other.map(link).join("")}</ul>` : ""}${notes(list)}`,
    initial: { "/api/regions": list },
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: "按地区", path: "/regions" }])],
  };
}

function regionPage(data: Snapshot, code: string, now: number, origin: string): Page | null {
  const detail = regionDetail(data, code, now);
  if (!detail) return null;
  const region = detail.region;
  const sections = detail.apps
    .map(({ app, status, plans }) => {
      if (status === "unavailable")
        return `<h2>${escapeHtml(app.name)}</h2><p>${escapeHtml(region.name)} App Store 未上架 ${escapeHtml(app.name)}。</p>`;
      const rows = plans
        .map(({ plan, price, total }) =>
          price
            ? `<tr><th scope="row">${escapeHtml(planName(plan))}${price.vs_monthly === null ? "" : `（${yearlySaving(price.vs_monthly)}）`}</th><td>${escapeHtml(price.display_price)}</td><td>${yuan(price.cny)}</td><td>${delta(price.vs_us)}</td><td>第 ${price.rank} / ${total}</td></tr>`
            : `<tr><th scope="row">${escapeHtml(planName(plan))}</th><td colspan="4">暂无可比较价格</td></tr>`,
        )
        .join("");
      return `<h2><a href="/apps/${app.id}">${escapeHtml(app.name)}</a></h2><table><thead><tr><th>套餐</th><th>标价</th><th>折合人民币</th><th>相对美区</th><th>便宜程度排名</th></tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join("");
  const meta = regionMeta(detail);
  const tax = region.tax
    ? `<p>${escapeHtml(region.name)} App Store 的标价不含税：${escapeHtml(region.tax.note)}。${taxRange(region.tax) ? `按 ${taxRange(region.tax)} 估算含税价区间，仅供参考。` : "各地税率不同，本站不估算含税价。"}<a href="${escapeHtml(region.tax.source)}" rel="noreferrer">税率来源</a></p>`
    : "";
  return {
    ...meta,
    content: `<h1>${escapeHtml(region.name)} App Store AI 订阅价格</h1><p>${escapeHtml(meta.description)}</p>${tax}${sections}${notes(detail)}<p><a href="/regions">全部地区</a></p>`,
    initial: { [`/api/regions/${code}`]: detail },
    missing: false,
    jsonLd: [
      breadcrumbLd(origin, [
        { name: "按地区", path: "/regions" },
        { name: region.name, path: `/regions/${code}` },
      ]),
    ],
  };
}

export function buildPage(
  data: Snapshot,
  path: string,
  now: number,
  origin: string,
  search = new URLSearchParams(),
): Page {
  const parts = path.split("/").filter(Boolean);
  const page =
    parts.length === 0
      ? homePage(data, now, origin)
      : parts[0] === "about"
        ? aboutPage(data, origin)
        : parts[0] === "changes"
          ? changesPage(origin)
          : parts[0] === "data-health"
            ? healthPage(data, now, origin)
          : parts[0] === "map"
            ? mapPage(data, parts[1], parts[2], now, origin)
          : parts[0] === "planner"
            ? plannerPage(data, search, now, origin)
          : parts[0] === "developers"
            ? developersPage(data, now, origin)
          : parts[0] === "tiers"
            ? tierPage(data, parts[1], now, origin)
          : parts[0] === "apps"
            ? appPage(data, parts[1], parts[2], now, origin)
            : parts.length === 1
              ? regionsPage(data, now, origin)
              : regionPage(data, parts[1], now, origin);
  return (
    page ?? {
      ...notFoundMeta(),
      content: `<h1>页面不存在</h1><p>没有找到这个应用、套餐、档位或地区。<a href="/">返回首页</a></p>`,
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
  if (url.pathname === "/tiers") return new URL(`/tiers/${DEFAULT_TIER}`, url);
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

export async function renderAppStore(request: Request, env: Env) {
  const url = new URL(request.url);
  const asset = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
  const headers = new Headers(asset.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("Content-Type", "text/html; charset=utf-8");
  const publicSite = env.PUBLIC_SITE === "true";
  const data = await loadSnapshot(env);
  const origin = siteOrigin(url.origin);
  const now = Date.now();
  const page = buildPage(data, url.pathname, now, origin, url.searchParams);
  if (page.history) {
    const history = await readHistory(env, data, page.history.app, page.history.plan);
    if (history) page.initial[`/api/apps/${history.app}/${history.plan.id}/history`] = history;
    page.content = page.content.replace(HISTORY_SLOT, history ? historyHtml(history) : "");
  }
  if (page.changes) {
    const feed = await readChanges(env, data);
    page.initial["/api/changes"] = feed;
    page.content = page.content.replace(CHANGES_SLOT, changesHtml(feed));
  }
  const canonical = origin + url.pathname;
  const og = page.missing ? null : ogCard(data, url.pathname, now);
  // A demo instance shows fictitious shops and must never be indexed.
  const robots = !publicSite || DEMO_MODE || page.missing ? "noindex, nofollow" : "index, follow";
  const tags = `<meta name="description" content="${escapeHtml(page.description)}"><link rel="canonical" href="${escapeHtml(canonical)}"><meta property="og:title" content="${escapeHtml(page.title)}"><meta property="og:description" content="${escapeHtml(page.description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${escapeHtml(SITE_NAME)}">${og ? ogTags(origin + ogImagePath(url.pathname, og), og.alt, page) : ""}<meta name="robots" content="${robots}"><link rel="alternate" type="application/rss+xml" title="${escapeHtml(`${SITE_NAME} · App Store 调价记录`)}" href="${escapeHtml(origin + FEED_PATH)}">${page.jsonLd
    .map((item) => `<script type="application/ld+json">${safeJson(item)}</script>`)
    .join("")}`;
  const html = new HTMLRewriter()
    .on("title", { element: (el) => void el.setInnerContent(page.title) })
    .on('meta[name="description"],meta[name="robots"],meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"],link[rel="alternate"][type="application/rss+xml"]', {
      element: (el) => void el.remove(),
    })
    .on("head", { element: (el) => void el.append(tags, { html: true }) })
    .on("#root", {
      element: (el) => void el.append(`<div class="ssr-fallback"><main>${page.content}</main></div>`, { html: true }),
    })
    .on("body", {
      element: (el) =>
        void el.append(`<script type="application/json" id="initial-data">${safeJson(page.initial)}</script>`, { html: true }),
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
