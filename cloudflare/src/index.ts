import { discovery } from "./seo/discovery";
import { feed, feedPath } from "./seo/feed";
import { HTML_LANG, splitLang } from "../shared/i18n";
import { appStorePage, legacyRedirect, renderAppStore } from "./seo/app-store";
import { json, RequestError } from "./auth";
import { routeApi } from "./router";
import { ogImage } from "./og/route";
import { ogPage } from "../shared/og-card";
import { openData, openDataPath } from "./open-data";
import { indexNowKeyFile } from "./indexnow";
import { cacheable, cached, invalidate } from "./cache";
import { SITE_URL, SITE_REDIRECT_HOSTS, siteName } from "../shared/site";

/** Former hosts, and the site's own host over plain HTTP, move to the canonical HTTPS address. */
const movedHost = (url: URL) =>
  url.origin !== SITE_URL &&
  (SITE_REDIRECT_HOSTS.includes(url.host) || (SITE_URL.startsWith("https://") && url.host === new URL(SITE_URL).host));

async function handle(request: Request, env: Env, url: URL, ctx: ExecutionContext) {
  if (url.pathname.startsWith("/api/")) return routeApi(request, env, ctx, url);
  if (openDataPath(url.pathname)) return openData(request, env, url);
  if (["GET", "HEAD"].includes(request.method)) {
    if (url.pathname === "/sitemap.xml" || url.pathname === "/robots.txt") return discovery(request, env);
    if (feedPath(url.pathname)) return feed(request, env);
    if (ogPage(url.pathname)) return ogImage(request, env, ctx);
    const key = indexNowKeyFile(env, url.pathname);
    if (key) return key;
    const moved = legacyRedirect(url);
    if (moved) return Response.redirect(moved.href, 301);
    if (appStorePage(url.pathname)) return renderAppStore(request, env);
    // Static files are served before the Worker runs; anything else that
    // reaches here is a path that does not exist.
    if (!/\.[^/]+$/.test(url.pathname)) return notFound(request, env, url);
  }
  return env.ASSETS.fetch(request);
}

async function notFound(request: Request, env: Env, url: URL) {
  let asset = await env.ASSETS.fetch(new Request(new URL("/index.html", url)));
  const { lang } = splitLang(url.pathname);
  if (lang !== "zh")
    asset = new HTMLRewriter()
      .on("html", { element: (el) => void el.setAttribute("lang", HTML_LANG[lang]) })
      .on(".boot-shell .brand-wordmark", { element: (el) => void el.setInnerContent(siteName(lang)) })
      .transform(asset);
  const headers = new Headers(asset.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(request.method === "HEAD" ? null : asset.body, {
    status: asset.ok ? 404 : asset.status,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      if (
        ["GET", "HEAD"].includes(request.method) &&
        movedHost(url) &&
        !url.pathname.startsWith("/api/")
      )
        return Response.redirect(`${SITE_URL}${url.pathname}${url.search}`, 301);
      invalidate(request);
      if (cacheable(request, env, url)) return await cached(request, env, ctx, () => handle(request, env, url, ctx));
      const response = await handle(request, env, url, ctx);
      if (request.headers.has("Cookie") || request.headers.has("Authorization")) {
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", "private, no-store");
        return new Response(response.body, { status: response.status, headers });
      }
      return response;
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.log(
        JSON.stringify({ event: "request_error", error: error instanceof Error ? error.message : "unknown" }),
      );
      return json({ error: "请求处理失败，请查看后台日志或稍后重试" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
