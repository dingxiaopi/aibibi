/**
 * Server-rendered App Store price pages. The text is for crawlers and the first
 * paint; the same API responses are embedded as initial data for the browser.
 * Independent of the shop catalog.
 */
import {
  AREA_NAMES,
  appDetail,
  findApp,
  findPlan,
  planBoard,
  regionDetail,
  regionsResponse,
  type AppDetailResponse,
  type PlanBoard,
  type RegionDetailResponse,
  type RegionsResponse,
  type Snapshot,
} from "../../shared/app-prices";
import { SITE_NAME, siteOrigin } from "../../shared/site";
import { currentSnapshot } from "../app-store";
import { escapeHtml, safeJson } from "./content";

const SEGMENT = "[a-z0-9-]{1,40}";
const PAGE = new RegExp(`^/(?:apps/${SEGMENT}(?:/${SEGMENT})?|regions(?:/${SEGMENT})?)$`);

export const appStorePage = (path: string) => PAGE.test(path);

type Page = {
  title: string;
  description: string;
  content: string;
  initial: Record<string, unknown>;
  missing: boolean;
};

export const yuan = (value: number) =>
  `¥${value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

/** Observation times are shown in China Standard Time, the site's audience. */
export function beijingTime(iso: string) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "时间未知";
  return `${new Date(at + 8 * 3_600_000).toISOString().slice(0, 16).replace("T", " ")} (UTC+8)`;
}

const planName = (board: PlanBoard) =>
  `${board.plan.label}${board.plan.period === "year" ? "" : " 月付"}`;

function boardTable(board: PlanBoard) {
  if (!board.prices.length) return "<p>暂无可比较的 App Store 价格。</p>";
  const rows = board.prices
    .map(
      (p) =>
        `<tr><td>${p.rank}</td><th scope="row"><a href="/regions/${p.code}">${escapeHtml(p.name)}</a></th><td>${escapeHtml(p.display_price)}</td><td>${yuan(p.cny)}</td><td>$${p.usd.toFixed(2)}</td><td>${p.vs_us === null ? "" : `${p.vs_us > 0 ? "+" : ""}${p.vs_us}%`}</td><td>${p.mark === "lowest" ? "最低" : p.mark === "highest" ? "最高" : ""}</td><td><time datetime="${escapeHtml(p.observed_at)}">${beijingTime(p.observed_at)}</time></td></tr>`,
    )
    .join("");
  return `<table><caption>${escapeHtml(planName(board))} · App Store 各地区价格（按人民币折算从低到高）</caption><thead><tr><th>排名</th><th>地区</th><th>标价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th><th>状态</th><th>采集时间</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function summary(name: string, board: PlanBoard) {
  const { lowest, highest, us } = board;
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

const notes = (data: { collected_at: string; fx: { source: string; updated_at: string }; stale_days: number }) =>
  `<p>价格读取自各地区 App Store 公开商品页的应用内购买列表，每条记录保留采集时间；人民币与美元折算使用 ${escapeHtml(data.fx.source)} 汇率（${escapeHtml(data.fx.updated_at)}），仅作比较。App Store 标价的税费口径因地区而异，购买前请以 App Store 结账页面为准。超过 ${data.stale_days} 天未更新的价格不参与排行。</p>`;

function appPage(data: Snapshot, appId: string, planId: string | undefined, now: number): Page | null {
  const detail = appDetail(data, appId, now) as AppDetailResponse | null;
  const app = findApp(data, appId);
  if (!detail || !app) return null;
  const plan = planId ? findPlan(data, appId, planId) : null;
  if (planId && !plan) return null;
  const board = plan
    ? planBoard(data, app, plan, now)
    : detail.plans.find((b) => b.plan.id === detail.featured) ?? detail.plans[0];
  const initial = { [`/api/apps/${appId}`]: detail };
  const others = detail.plans
    .filter((b) => b.plan.id !== board?.plan.id)
    .map((b) => `<li><a href="/apps/${appId}/${b.plan.id}">${escapeHtml(planName(b))}</a>${b.lowest ? `：最低 ${escapeHtml(b.lowest.name)} 约 ${yuan(b.lowest.cny)}` : ""}</li>`)
    .join("");
  const unavailable = detail.unavailable.map((r) => escapeHtml(r.name)).join("、");
  if (!board)
    return { title: `${app.name} App Store 价格 · ${SITE_NAME}`, description: `${app.name} 暂无已登记套餐。`, content: `<h1>${escapeHtml(app.name)}</h1>`, initial, missing: false };
  const title = plan
    ? `${planName(board)} 哪个区最便宜 · App Store 各地区价格排行 · ${SITE_NAME}`
    : `${app.name} 各地区 App Store 订阅价格对比 · ${SITE_NAME}`;
  const description = summary(planName(board), board);
  const content = `<h1>${escapeHtml(plan ? `${planName(board)} 各地区 App Store 价格` : `${app.name} 各地区 App Store 订阅价格`)}</h1><p>${escapeHtml(description)}</p>${boardTable(board)}${others ? `<h2>${escapeHtml(app.name)} 其他套餐</h2><ul>${others}</ul>` : ""}${unavailable ? `<p>未上架地区：${unavailable}。</p>` : ""}${notes(detail)}<p><a href="/regions">按地区查看</a></p>`;
  return { title, description, content, initial, missing: false };
}

function regionsPage(data: Snapshot, now: number): Page {
  const list = regionsResponse(data, now) as RegionsResponse;
  const groups = Object.entries(AREA_NAMES)
    .map(([area, label]) => {
      const items = list.regions.filter((r) => r.area === area);
      return items.length
        ? `<h2>${label}</h2><ul>${items.map((r) => `<li><a href="/regions/${r.code}">${escapeHtml(r.name)}</a>（${escapeHtml(r.currency)}，${r.plans} 个套餐有价格）</li>`).join("")}</ul>`
        : "";
    })
    .join("");
  const other = list.regions.filter((r) => !r.area);
  const description = `${list.regions.length} 个地区的 App Store 中 ChatGPT、Claude、Gemini 订阅价格，按地区查看本币标价与人民币折算。`;
  return {
    title: `各地区 App Store AI 订阅价格 · ${SITE_NAME}`,
    description,
    content: `<h1>按地区查看 App Store 价格</h1><p>${escapeHtml(description)}</p>${groups}${other.length ? `<ul>${other.map((r) => `<li><a href="/regions/${r.code}">${escapeHtml(r.name)}</a></li>`).join("")}</ul>` : ""}${notes(list)}`,
    initial: { "/api/regions": list },
    missing: false,
  };
}

function regionPage(data: Snapshot, code: string, now: number): Page | null {
  const detail = regionDetail(data, code, now) as RegionDetailResponse | null;
  if (!detail) return null;
  const region = detail.region;
  const sections = detail.apps
    .map(({ app, status, plans }) => {
      if (status === "unavailable") return `<h2>${escapeHtml(app.name)}</h2><p>${escapeHtml(region.name)} App Store 未上架 ${escapeHtml(app.name)}。</p>`;
      const rows = plans
        .map(({ plan, price, total }) =>
          price
            ? `<tr><th scope="row">${escapeHtml(plan.label)}</th><td>${escapeHtml(price.display_price)}</td><td>${yuan(price.cny)}</td><td>${price.vs_us === null ? "" : `${price.vs_us > 0 ? "+" : ""}${price.vs_us}%`}</td><td>第 ${price.rank} / ${total}</td></tr>`
            : `<tr><th scope="row">${escapeHtml(plan.label)}</th><td colspan="4">暂无可比较价格</td></tr>`,
        )
        .join("");
      return `<h2><a href="/apps/${app.id}">${escapeHtml(app.name)}</a></h2><table><thead><tr><th>套餐</th><th>标价</th><th>折合人民币</th><th>相对美区</th><th>便宜程度排名</th></tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join("");
  const listed = detail.apps.filter((a) => a.status !== "unavailable").map((a) => a.app.name);
  const description = listed.length
    ? `${region.name} App Store 的 ${listed.join("、")} 订阅价格（${region.currency}），附人民币折算、相对美区价格与各套餐全球排名。`
    : `${region.name} App Store 目前未上架 ChatGPT、Claude、Gemini。`;
  return {
    title: `${region.name} App Store AI 订阅价格 · ChatGPT、Claude、Gemini · ${SITE_NAME}`,
    description,
    content: `<h1>${escapeHtml(region.name)} App Store AI 订阅价格</h1><p>${escapeHtml(description)}</p>${sections}${notes(detail)}<p><a href="/regions">全部地区</a></p>`,
    initial: { [`/api/regions/${code}`]: detail },
    missing: false,
  };
}

export function buildPage(data: Snapshot, path: string, now: number): Page {
  const parts = path.split("/").filter(Boolean);
  const page =
    parts[0] === "apps"
      ? appPage(data, parts[1], parts[2], now)
      : parts.length === 1
        ? regionsPage(data, now)
        : regionPage(data, parts[1], now);
  return (
    page ?? {
      title: `页面不存在 · ${SITE_NAME}`,
      description: "没有找到这个应用、套餐或地区。",
      content: `<h1>页面不存在</h1><p>没有找到这个应用、套餐或地区。<a href="/regions">查看全部地区</a></p>`,
      initial: {},
      missing: true,
    }
  );
}

export async function renderAppStore(request: Request, env: Env) {
  const url = new URL(request.url);
  const asset = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
  const headers = new Headers(asset.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("Content-Type", "text/html; charset=utf-8");
  const publicSite = env.PUBLIC_SITE === "true";
  const page = buildPage(await currentSnapshot(env), url.pathname, Date.now());
  const canonical = siteOrigin(url.origin) + url.pathname;
  const robots = !publicSite || page.missing ? "noindex, nofollow" : "index, follow";
  const tags = `<meta name="description" content="${escapeHtml(page.description)}"><link rel="canonical" href="${escapeHtml(canonical)}"><meta property="og:title" content="${escapeHtml(page.title)}"><meta property="og:description" content="${escapeHtml(page.description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${escapeHtml(SITE_NAME)}"><meta name="robots" content="${robots}">`;
  const html = new HTMLRewriter()
    .on("title", { element: (el) => void el.setInnerContent(page.title) })
    .on('meta[name="description"],meta[name="robots"],meta[property^="og:"],link[rel="canonical"]', {
      element: (el) => void el.remove(),
    })
    .on("head", { element: (el) => void el.append(tags, { html: true }) })
    .on("#root", {
      element: (el) => void el.append(`<div class="ssr-fallback">${page.content}</div>`, { html: true }),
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
