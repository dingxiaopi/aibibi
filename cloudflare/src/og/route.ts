/**
 * GET /apps/{app}/og.png, /apps/{app}/{plan}/og.png and /tiers/{tier}/og.png:
 * the share image of that page (shared/og-card.ts).
 *
 * Images are drawn only on a cache miss. The address carries the card's version
 * (`?v=`), which pages print in og:image; a matching request is drawn once,
 * then served from the isolate and the colo's edge cache as immutable. A missing
 * or outdated version (an older page, or a snapshot pushed since) redirects to
 * the current one, so a stale image is never cached under a new address.
 */
import yoga from "satori/yoga.wasm";
import resvg from "@resvg/resvg-wasm/index_bg.wasm";
import { ogCard, ogImagePath, ogPage, ogVersion, OG_FILE, type OgCard } from "../../shared/og-card";
import { SITE_LOGO } from "../../shared/site";
import { loadSnapshot, snapshotNow } from "../official-data";
import { initRenderer, renderCard, OG_FONT_DIR, OG_FONTS, type OgAssets } from "./render";

const IMMUTABLE = "public, max-age=31536000, immutable";
const MEMORY_ENTRIES = 24;
/** Recently drawn images of this isolate, by cache key. */
const memory = new Map<string, Uint8Array>();
/** Draws in progress, so simultaneous crawlers of one image share the work. */
const pending = new Map<string, Promise<Uint8Array>>();
let assets: Promise<OgAssets> | null = null;

async function asset(env: Env, origin: string, path: string) {
  const response = await env.ASSETS.fetch(new Request(new URL(path, origin)));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.arrayBuffer();
}

/** Fonts and the logo come from the static assets of the same deployment, once per isolate. */
function loadAssets(env: Env, origin: string) {
  assets ??= (async () => {
    const fonts = await Promise.all(OG_FONTS.map((f) => asset(env, origin, OG_FONT_DIR + f.file)));
    let logo: string | null = null;
    if (/^\/[^?#]*\.svg$/i.test(SITE_LOGO)) {
      try {
        const bytes = new Uint8Array(await asset(env, origin, SITE_LOGO));
        logo = `data:image/svg+xml;base64,${btoa(String.fromCharCode(...bytes))}`;
      } catch {
        // Without the logo the card shows the site name alone.
      }
    }
    return { fonts, logo };
  })().catch((error) => {
    assets = null;
    throw error;
  });
  return assets;
}

async function draw(env: Env, origin: string, card: OgCard) {
  await initRenderer(yoga, resvg);
  return renderCard(card, await loadAssets(env, origin));
}

function remember(key: string, png: Uint8Array) {
  if (memory.size >= MEMORY_ENTRIES) memory.delete(memory.keys().next().value!);
  memory.set(key, png);
}

const png = (request: Request, body: Uint8Array, cacheControl: string, source: string) =>
  new Response(request.method === "HEAD" ? null : (body as Uint8Array<ArrayBuffer>), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(body.byteLength),
      "Cache-Control": cacheControl,
      "X-Cache": source,
    },
  });

export async function ogImage(request: Request, env: Env, ctx: ExecutionContext) {
  const url = new URL(request.url);
  const page = ogPage(url.pathname);
  const data = await loadSnapshot(env);
  const card = page ? ogCard(data, page, snapshotNow(data)) : null;
  if (!page || !card)
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  const version = ogVersion(card);
  if (url.searchParams.get("v") !== version || [...url.searchParams.keys()].length !== 1)
    return new Response(null, {
      status: 302,
      headers: { Location: ogImagePath(page, card), "Cache-Control": "public, max-age=60" },
    });
  const publicSite = env.PUBLIC_SITE === "true";
  const edgeOn = publicSite && Number(env.EDGE_CACHE_SECONDS) > 0;
  const cacheControl = publicSite ? IMMUTABLE : "private, no-store";
  // The deployment is part of the key, so a new drawing never meets an old image.
  const key = `${url.origin}${page}/${OG_FILE}?v=${version}&__bijia_deployment=${env.CF_VERSION_METADATA?.id || "local"}`;
  const kept = memory.get(key);
  if (kept) return png(request, kept, cacheControl, "memory");
  const edge = (caches as unknown as { default: Cache }).default;
  if (edgeOn) {
    const stored = await edge.match(key);
    if (stored) {
      const body = new Uint8Array(await stored.arrayBuffer());
      remember(key, body);
      return png(request, body, cacheControl, "edge");
    }
  }
  let drawing = pending.get(key);
  if (!drawing) {
    drawing = draw(env, url.origin, card).finally(() => pending.delete(key));
    pending.set(key, drawing);
  }
  const body = await drawing;
  remember(key, body);
  if (edgeOn) ctx.waitUntil(edge.put(key, png(new Request(key), body, IMMUTABLE, "miss")));
  return png(request, body, cacheControl, "miss");
}
