/**
 * RSS feed of recorded App Store price changes, newest first, across every
 * registered app and plan. Built from price_history; the first record of each
 * region is a baseline, not a change, and never appears as an item.
 */
import { planName, signedPercent } from "../../shared/app-store-meta";
import { changeFeed } from "../../shared/price-history";
import { DEMO_MODE, SITE_NAME, siteOrigin } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { readAllHistory } from "../price-history";
import { escapeHtml } from "./content";
import { FEED_PATH } from "./structured-data";

export const FEED_ITEMS = 50;

export async function feed(request: Request, env: Env) {
  const url = new URL(request.url);
  const origin = siteOrigin(url.origin);
  const data = await loadSnapshot(env);
  const items = changeFeed(data, await readAllHistory(env), FEED_ITEMS).changes;
  const entries = items.map((item) => {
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
