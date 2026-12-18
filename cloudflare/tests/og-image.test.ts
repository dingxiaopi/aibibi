import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import type { Snapshot } from "../shared/app-prices";
import { ogCard, OG_HEIGHT, OG_WIDTH } from "../shared/og-card";
import { initRenderer, renderCard, OG_FONTS } from "../src/og/render";
import bundled from "../shared/official-prices.json";

const data = bundled as unknown as Snapshot;
const NOW = Date.parse(data.collected_at) + 3_600_000;
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const WASM = {
  yoga: fileURLToPath(new URL("../node_modules/satori/yoga.wasm", import.meta.url)),
  resvg: fileURLToPath(new URL("../node_modules/@resvg/resvg-wasm/index_bg.wasm", import.meta.url)),
};
const STATIC = new URL("../web/static", import.meta.url);

/** PNG signature and IHDR size. */
function pngSize(bytes: Uint8Array) {
  assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return [view.getUint32(16), view.getUint32(20)];
}

test("fonts written by npm run og:fonts are present and small", () => {
  let total = 0;
  for (const f of OG_FONTS) {
    const path = new URL(`fonts/og/${f.file}`, `${STATIC.href}/`);
    assert.ok(existsSync(path), f.file);
    total += readFileSync(path).byteLength;
  }
  assert.ok(total < 600_000, `font subsets are ${total} bytes`);
});

test("plan, app, tier and empty cards draw as 1200×630 PNG in Node", async () => {
  await initRenderer(file("node_modules/satori/yoga.wasm"), file("node_modules/@resvg/resvg-wasm/index_bg.wasm"));
  const fonts = OG_FONTS.map((f) => {
    const b = file(`web/static/fonts/og/${f.file}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
  for (const [path, now] of [
    ["/apps/chatgpt/plus-month", NOW],
    ["/apps/claude", NOW],
    ["/tiers/top", NOW],
    ["/apps/gemini/pro-month", NOW + 400 * 86_400_000],
  ] as const) {
    const png = await renderCard(ogCard(data, path, now)!, { fonts, logo: null });
    assert.deepEqual(pngSize(png), [OG_WIDTH, OG_HEIGHT], path);
  }
});

let mf: Miniflare;
const call = (path: string, method = "GET") =>
  mf.dispatchFetch(`https://example.test${path}`, { method, redirect: "manual" });

/** The Worker with its real WebAssembly modules, run in workerd as on Cloudflare. */
before(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("../src/index.ts", import.meta.url))],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
    plugins: [
      {
        name: "wasm-modules",
        setup(builder) {
          builder.onResolve({ filter: /\.wasm$/ }, (args) => ({ path: `./${basename(args.path)}`, external: true }));
        },
      },
    ],
  });
  const asset =
    '<!doctype html><html><head><title>default</title></head><body><div id="root"></div></body></html>';
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: [
        // Relative names: the contents are given, nothing is read from or written to disk.
        { type: "ESModule", path: "og-worker.mjs", contents: result.outputFiles[0].text },
        { type: "CompiledWasm", path: "yoga.wasm", contents: new Uint8Array(readFileSync(WASM.yoga)) },
        { type: "CompiledWasm", path: "index_bg.wasm", contents: new Uint8Array(readFileSync(WASM.resvg)) },
      ],
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings: { PUBLIC_SITE: "true", EDGE_CACHE_SECONDS: "300" },
      serviceBindings: {
        ASSETS: async (request: Request) => {
          const path = new URL(request.url).pathname;
          const local = new URL(`.${path}`, `${STATIC.href}/`);
          if (path !== "/" && path !== "/index.html" && existsSync(local))
            return new Response(readFileSync(local));
          if (path === "/index.html") return new Response(asset, { headers: { "Content-Type": "text/html" } });
          return new Response("missing", { status: 404 });
        },
      },
    }),
  );
  const db = await mf.getD1Database("DB");
  for (const name of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${name}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
});
after(async () => mf?.dispose());

const meta = (html: string, attr: string, name: string) =>
  new RegExp(`<meta ${attr}="${name}" content="([^"]*)">`).exec(html)?.[1] ?? null;

test("plan, app and tier pages print og:image and twitter:image; other pages do not", async () => {
  for (const path of ["/apps/chatgpt/plus-month", "/apps/claude", "/tiers/main"]) {
    const html = await (await call(path)).text();
    const image = meta(html, "property", "og:image");
    assert.match(image ?? "", new RegExp(`^https://example\\.test${path}/og\\.png\\?v=[0-9a-f]{14}$`), path);
    assert.equal(meta(html, "name", "twitter:image"), image);
    assert.equal(meta(html, "name", "twitter:card"), "summary_large_image");
    assert.equal(meta(html, "property", "og:image:width"), "1200");
    assert.equal(meta(html, "property", "og:image:height"), "630");
    assert.ok(meta(html, "property", "og:image:alt"));
  }
  for (const path of ["/", "/regions/tr", "/about", "/apps/chatgpt/nope"]) {
    const html = await (await call(path)).text();
    assert.equal(meta(html, "property", "og:image"), null, path);
  }
});

test("the image is drawn in workerd once, then served from cache as immutable; old versions redirect", async () => {
  const html = await (await call("/apps/chatgpt/plus-month")).text();
  const image = new URL(meta(html, "property", "og:image")!);

  const bare = await call("/apps/chatgpt/plus-month/og.png");
  assert.equal(bare.status, 302);
  assert.equal(bare.headers.get("location"), image.pathname + image.search);
  const old = await call("/apps/chatgpt/plus-month/og.png?v=00000000000000");
  assert.equal(old.status, 302);
  assert.equal(old.headers.get("location"), image.pathname + image.search);

  const first = await call(image.pathname + image.search);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("content-type"), "image/png");
  assert.equal(first.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(first.headers.get("x-cache"), "miss");
  assert.deepEqual(pngSize(new Uint8Array(await first.arrayBuffer())), [OG_WIDTH, OG_HEIGHT]);

  const second = await call(image.pathname + image.search);
  assert.equal(second.headers.get("x-cache"), "memory");
  await second.arrayBuffer();

  const head = await call(image.pathname + image.search, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-type"), "image/png");

  for (const path of ["/apps/chatgpt/nope/og.png", "/tiers/nope/og.png"]) {
    const missing = await call(path);
    assert.equal(missing.status, 404, path);
    await missing.arrayBuffer();
  }
});

test("tier images draw in workerd too", async () => {
  const html = await (await call("/tiers/top")).text();
  const image = new URL(meta(html, "property", "og:image")!);
  const response = await call(image.pathname + image.search);
  assert.equal(response.status, 200);
  assert.deepEqual(pngSize(new Uint8Array(await response.arrayBuffer())), [OG_WIDTH, OG_HEIGHT]);
});
