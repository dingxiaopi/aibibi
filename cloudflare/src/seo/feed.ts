/**
 * RSS feed of recorded App Store price changes, newest first, across every
 * registered app and plan. Built from price_history; the first record of each
 * region is a baseline, not a change, and never appears as an item.
 */
import { planName, signedPercent } from "../../shared/app-store-meta";
import { HTML_LANG, localePath, splitLang } from "../../shared/i18n";
import { localize } from "../../shared/names-en";
import { changeFeed } from "../../shared/price-history";
import { DEMO_MODE, siteOrigin } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { readAllHistory } from "../price-history";
import { escapeHtml } from "./content";
import { FEED_PATH } from "./structured-data";
import { feedTitle } from "./app-store";

export const FEED_ITEMS = 50;

/** Feed addresses: /feed.xml in Chinese, /en/feed.xml in English. */
export const feedPath = (path: string) => splitLang(path).path === FEED_PATH;

export async function feed(request: Request, env: Env) {
  const url = new URL(request.url);
  const { lang } = splitLang(url.pathname);
  const origin = siteOrigin(url.origin);
  const data = localize(await loadSnapshot(env), lang);
  const items = changeFeed(data, await readAllHistory(env), FEED_ITEMS).changes;
  const entries = items.map((item) => {
    const link = origin + localePath(lang, `/apps/${item.app.id}/${item.plan.id}`);
    const plan = planName(item.plan, lang);
    const title =
      lang === "en"
        ? `${plan} · ${item.name} ${item.pct < 0 ? "price cut" : "price rise"} ${signedPercent(item.pct)}`
        : `${plan} · ${item.name}${item.pct < 0 ? "降价" : "涨价"} ${signedPercent(item.pct)}`;
    const description =
      lang === "en"
        ? `${plan} in the ${item.name} App Store changed from ${item.from.display_price} to ${item.to.display_price} (${signedPercent(item.pct)}, on the local list price).`
        : `${item.name} App Store 的 ${plan} 从 ${item.from.display_price} 调整为 ${item.to.display_price}（${signedPercent(item.pct)}，按本币标价计算）。`;
    return `<item><title>${escapeHtml(title)}</title><link>${escapeHtml(link)}</link><guid isPermaLink="false">${escapeHtml(`${item.app.id}/${item.plan.id}/${item.code}/${item.at}`)}</guid><pubDate>${new Date(item.at).toUTCString()}</pubDate><description>${escapeHtml(description)}</description></item>`;
  });
  const updated = items[0]?.at ?? data.collected_at;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${escapeHtml(feedTitle(lang))}</title><link>${escapeHtml(origin + localePath(lang, "/"))}</link><atom:link href="${escapeHtml(origin + localePath(lang, FEED_PATH))}" rel="self" type="application/rss+xml"/><description>${
    lang === "en"
      ? "AI subscription price changes in App Store regions, recorded on local list prices with the original observation times."
      : "各地区 App Store 的 AI 订阅调价，按本币标价记录，保留原观察时间。"
  }</description><language>${HTML_LANG[lang]}</language>${Number.isFinite(Date.parse(updated)) ? `<lastBuildDate>${new Date(updated).toUTCString()}</lastBuildDate>` : ""}${entries.join("")}</channel></rss>`;
  const publicSite = env.PUBLIC_SITE === "true" && !DEMO_MODE;
  const headers: Record<string, string> = {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": publicSite ? "public, max-age=900" : "private, no-store",
  };
  if (!publicSite) headers["X-Robots-Tag"] = "noindex";
  return new Response(request.method === "HEAD" ? null : xml, { headers });
}
