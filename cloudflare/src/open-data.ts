/**
 * Open data served by the Worker: CSV downloads and the embeddable price table.
 *
 * Both are GET-only, computed from the snapshot in memory (no per-request D1
 * query once loaded) and cached at the edge like the public pages (src/cache.ts).
 * Query strings are canonicalised by redirect so random parameters cannot
 * multiply cache entries; neither path offers anything but reading.
 */
import { appDetail, type PlanBoard } from "../shared/app-prices";
import { boardSummary, beijingTime, dollars, planName, selectedBoard, yuan } from "../shared/app-store-meta";
import { csvExport, csvPath, EMBED, embedOptions, embedQuery, type EmbedOptions } from "../shared/open-data";
import { DEMO_MODE, SITE_NAME, siteOrigin } from "../shared/site";
import { loadSnapshot, snapshotNow } from "./official-data";
import { escapeHtml } from "./seo/content";

export const openDataPath = (path: string) => csvPath(path) || EMBED.test(path);

const publicCache = (env: Env) => env.PUBLIC_SITE === "true" && !DEMO_MODE;

function text(request: Request, body: string, status: number, headers: Record<string, string>) {
  return new Response(request.method === "HEAD" ? null : body, { status, headers });
}

export async function openData(request: Request, env: Env, url: URL) {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("方法不支持", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  return csvPath(url.pathname) ? csv(request, env, url) : embed(request, env, url);
}

async function csv(request: Request, env: Env, url: URL) {
  // Files take no parameters; one address per file keeps the edge cache small.
  if (url.search) return Response.redirect(new URL(url.pathname, url).href, 301);
  const data = await loadSnapshot(env);
  const file = csvExport(data, url.pathname, snapshotNow(data));
  const common = {
    "Access-Control-Allow-Origin": "*",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
  };
  if (!file)
    return text(request, "没有这个套餐或地区\n", 404, {
      ...common,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    });
  return text(request, file.body, 200, {
    ...common,
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${file.filename}"`,
    "Cache-Control": publicCache(env) ? "public, max-age=300" : "private, no-store",
  });
}

/** Self-contained styles: the widget loads no script, font or image from anywhere. */
const STYLE = `
:root{color-scheme:light;--bg:#fff;--fg:#14161a;--muted:#5d6470;--line:#e5e7eb;--accent:#0f766e;--low:#047857}
:root[data-theme=dark]{color-scheme:dark;--bg:#111418;--fg:#eef1f4;--muted:#9aa3ad;--line:#2a3038;--accent:#5eead4;--low:#6ee7b7}
@media (prefers-color-scheme:dark){:root[data-theme=auto]{color-scheme:dark;--bg:#111418;--fg:#eef1f4;--muted:#9aa3ad;--line:#2a3038;--accent:#5eead4;--low:#6ee7b7}}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--fg)}
body{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;padding:12px 14px}
a{color:inherit}header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}
h1{font-size:15px;margin:0;font-weight:650}header span{color:var(--muted);font-size:12px;white-space:nowrap}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:7px 6px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;height:37px}
thead th{height:auto;font-size:12px;font-weight:500;color:var(--muted)}
td.n,th.n{text-align:right}td.rank{color:var(--muted);width:2em}td.region{white-space:normal}
tr.low td.cv{color:var(--low);font-weight:650}small{color:var(--muted);font-size:11px}
td a{text-decoration:none;border-bottom:1px dotted var(--muted)}
footer{display:flex;justify-content:space-between;gap:10px;margin-top:8px;color:var(--muted);font-size:12px}
footer a.brand{color:var(--accent);font-weight:650;text-decoration:none;white-space:nowrap}
p.empty{color:var(--muted)}
@media (max-width:420px){.at{display:none}body{padding:10px}footer{flex-direction:column;gap:2px}}
`;

function widget(origin: string, board: PlanBoard, app: { id: string; name: string }, options: EmbedOptions) {
  const name = planName(board.plan);
  const pagePath = `/apps/${app.id}/${board.plan.id}`;
  const converted = (p: PlanBoard["prices"][number]) => (options.currency === "usd" ? dollars(p.usd) : yuan(p.cny));
  const shown = board.prices.slice(0, options.rows);
  const date = (iso: string) => beijingTime(iso).slice(0, 10);
  const rows = shown
    .map(
      (p) =>
        `<tr${p.mark === "lowest" ? ' class="low"' : ""}><td class="rank">${p.rank}</td><td class="region">${escapeHtml(p.name)}</td><td class="n"><a href="${escapeHtml(p.source_url)}" target="_blank" rel="noopener noreferrer" title="App Store 来源">${escapeHtml(p.display_price)}</a>${p.tax ? " <small>不含税</small>" : ""}</td><td class="n cv">${converted(p)}</td><td class="n at"><time datetime="${escapeHtml(p.observed_at)}">${date(p.observed_at)}</time></td></tr>`,
    )
    .join("");
  const table = shown.length
    ? `<table><thead><tr><th>#</th><th>地区</th><th class="n">App Store 标价</th><th class="n">折合${options.currency === "usd" ? "美元" : "人民币"}</th><th class="n at">采集日期</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="empty">${escapeHtml(boardSummary(board))}</p>`;
  const latest = shown.reduce((at, p) => (p.observed_at > at ? p.observed_at : at), "");
  const more = board.prices.length > shown.length ? `前 ${shown.length} / ${board.prices.length} 个地区` : `${board.prices.length} 个地区`;
  const title = `${name} · App Store 各地区价格 · ${SITE_NAME}`;
  return `<!doctype html><html lang="zh-CN" data-theme="${options.theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(origin + pagePath)}"><style>${STYLE}</style></head><body><header><h1><a href="${escapeHtml(origin + pagePath)}" target="_blank" rel="noopener">${escapeHtml(name)}</a></h1>${shown.length ? `<span>最便宜的${more}</span>` : ""}</header>${table}<footer><span>App Store 公开标价${latest ? `，采集于 ${escapeHtml(beijingTime(latest))}` : ""}；折算仅供比较</span><a class="brand" href="${escapeHtml(origin + pagePath)}" target="_blank" rel="noopener">来自 ${escapeHtml(SITE_NAME)} ↗</a></footer></body></html>`;
}

async function embed(request: Request, env: Env, url: URL) {
  const [, appId, planId] = EMBED.exec(url.pathname)!;
  const data = await loadSnapshot(env);
  const detail = appDetail(data, appId, snapshotNow(data));
  const board = detail && selectedBoard(detail, planId);
  const html = {
    "Content-Type": "text/html; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // Any site may frame the table; it runs no script and loads nothing else.
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *; base-uri 'none'; form-action 'none'",
  };
  if (!detail || !board)
    return text(request, `<!doctype html><meta charset="utf-8"><title>没有这个套餐</title><p>没有这个应用或套餐。</p>`, 404, {
      ...html,
      "Cache-Control": "no-store",
    });
  const options = embedOptions(url.searchParams);
  // One address per table: the plan is always explicit and only known, non-default options stay.
  const canonical = `/embed/${appId}/${board.plan.id}${embedQuery(options)}`;
  if (canonical !== url.pathname + url.search) return Response.redirect(new URL(canonical, url).href, 301);
  const origin = siteOrigin(url.origin);
  return text(request, widget(origin, board, detail.app, options), 200, {
    ...html,
    "Cache-Control": publicCache(env) ? "public, max-age=300" : "private, no-store",
  });
}
