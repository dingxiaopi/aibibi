import { siteOrigin, DEMO_MODE } from "../../shared/site";
import { loadSnapshot } from "../official-data";
import { TIERS } from "../../shared/plan-tiers";
import { MAP_PATH, mapPath } from "../../shared/price-map";
import { escapeHtml } from "./content";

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
  const lastmod = Number.isFinite(Date.parse(data.collected_at))
    ? `<lastmod>${new Date(data.collected_at).toISOString()}</lastmod>`
    : "";
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
    .map((path) => `<url><loc>${escapeHtml(origin + path)}</loc>${path === "/about" ? "" : lastmod}</url>`)
    .join("")}</urlset>`;
  return new Response(request.method === "HEAD" ? null : xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
