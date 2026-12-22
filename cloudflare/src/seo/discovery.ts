import { siteOrigin, DEMO_MODE } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { readAllHistory } from "../price-history";
import { lastChanged } from "./price-pages";
import { TIERS } from "../../shared/plan-tiers";
import { MAP_PATH, mapPath } from "../../shared/price-map";
import { GUIDE_PATH } from "../../shared/purchase-guide";
import { PAYMENT_DATES } from "../../shared/payment-methods";
import { escapeHtml } from "./content";
import { HTML_LANG, LANGS, localePath } from "../../shared/i18n";

/** robots.txt and the sitemap of every app, plan and region page. Private and demo sites ask not to be crawled. */
export async function discovery(request: Request, env: Env) {
  const url = new URL(request.url);
  if (env.PUBLIC_SITE !== "true" || DEMO_MODE)
    return new Response("User-agent: *\nDisallow: /\n", {
      status: url.pathname === "/robots.txt" ? 200 : 404,
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
    });
  const origin = siteOrigin(url.origin);
  if (url.pathname === "/robots.txt")
    return new Response(
      request.method === "HEAD" ? null : `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`,
      { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
    );
  const data = await loadSnapshot(env);
  const paths = [
    "/",
    "/regions",
    "/changes",
    "/data-health",
    "/planner",
    GUIDE_PATH,
    MAP_PATH,
    ...data.apps.map((app) => mapPath(app.id)),
    ...TIERS.map((t) => `/tiers/${t.id}`),
    "/about",
    "/developers",
    ...data.apps.flatMap((app) => [
      `/apps/${app.id}`,
      ...data.plans.filter((p) => p.app === app.id).map((p) => `/apps/${app.id}/${p.id}`),
    ]),
    ...data.regions.map((r) => `/regions/${r.code}`),
  ];
  const changed = lastChanged(data, await readAllHistory(env));
  // Data health reports the collection itself, so every collection changes it.
  if (Number.isFinite(Date.parse(data.collected_at))) changed.set("/data-health", Date.parse(data.collected_at));
  changed.set(GUIDE_PATH, Date.parse(PAYMENT_DATES.checked));
  const lastmod = (path: string) => {
    const at = changed.get(path);
    return at === undefined ? "" : `<lastmod>${new Date(at).toISOString()}</lastmod>`;
  };
  // Every page in both languages, each listing its alternates (x-default is the Chinese page).
  const alternates = (path: string) =>
    LANGS.map(
      (lang) => `<xhtml:link rel="alternate" hreflang="${HTML_LANG[lang]}" href="${escapeHtml(origin + localePath(lang, path))}"/>`,
    ).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(origin + path)}"/>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${LANGS.flatMap((lang) =>
    paths.map(
      (path) =>
        `<url><loc>${escapeHtml(origin + localePath(lang, path))}</loc>${lastmod(path)}${alternates(path)}</url>`,
    ),
  ).join("")}</urlset>`;
  return new Response(request.method === "HEAD" ? null : xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
