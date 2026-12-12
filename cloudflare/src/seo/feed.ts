/**
 * RSS feed of recorded App Store price changes, newest first, across every
 * registered app and plan. Built from price_history; the first record of each
 * region is a baseline, not a change, and never appears as an item.
 */
import { planName, signedPercent } from "../../shared/app-store-meta";
import { historyResponse, type HistoryRow, type PriceChange } from "../../shared/price-history";
import type { PlanRef } from "../../shared/app-prices";
import { DEMO_MODE, SITE_NAME, siteOrigin } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { allHistory } from "../repo/price_history";
import { escapeHtml } from "./content";
import { FEED_PATH } from "./structured-data";

export const FEED_ITEMS = 50;

type Item = PriceChange & { app: { id: string; name: string }; plan: PlanRef };

export async function feed(request: Request, env: Env) {
  const url = new URL(request.url);
  const origin = siteOrigin(url.origin);
  const data = await loadSnapshot(env);
  let rows: HistoryRow[] = [];
  try {
    rows = (await allHistory(env).all<HistoryRow>()).results;
  } catch {
    // Before migration 0013 runs there is simply no history yet.
  }
  const items: Item[] = [];
  for (const app of data.apps)
    for (const plan of data.plans.filter((p) => p.app === app.id)) {
      const history = historyResponse(data, app.id, plan.id, rows);
      for (const change of history?.changes ?? []) items.push({ ...change, app, plan: history!.plan });
    }
  items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.code.localeCompare(b.code));
  const entries = items.slice(0, FEED_ITEMS).map((item) => {
    const link = `${origin}/apps/${item.app.id}/${item.plan.id}`;
    const title = `${planName(item.plan)} · ${item.name}${item.pct < 0 ? "降价" : "涨价"} ${signedPercent(item.pct)}`;
    const description = `${item.name} App Store 的 ${planName(item.plan)} 从 ${item.from.display_price} 调整为 ${item.to.display_price}（${signedPercent(item.pct)}，按本币标价计算）。`;
    return `<item><title>${escapeHtml(title)}</title><link>${escapeHtml(link)}</link><guid isPermaLink="false">${escapeHtml(`${item.app.id}/${item.plan.id}/${item.code}/${item.at}`)}</guid><pubDate>${new Date(item.at).toUTCString()}</pubDate><description>${escapeHtml(description)}</description></item>`;
  });
  const updated = items[0]?.at ?? data.collected_at;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${escapeHtml(`${SITE_NAME} · App Store 调价记录`)}</title><link>${escapeHtml(`${origin}/`)}</link><atom:link href="${escapeHtml(origin + FEED_PATH)}" rel="self" type="application/rss+xml"/><description>各地区 App Store 的 AI 订阅调价，按本币标价记录，保留原观察时间。</description><language>zh-CN</language>${Number.isFinite(Date.parse(updated)) ? `<lastBuildDate>${new Date(updated).toUTCString()}</lastBuildDate>` : ""}${entries.join("")}</channel></rss>`;
  const publicSite = env.PUBLIC_SITE === "true" && !DEMO_MODE;
  const headers: Record<string, string> = {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": publicSite ? "public, max-age=900" : "private, no-store",
  };
  if (!publicSite) headers["X-Robots-Tag"] = "noindex";
  return new Response(request.method === "HEAD" ? null : xml, { headers });
}
