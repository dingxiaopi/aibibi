import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { FIXTURE_NOW, workerScript } from "./helpers/worker";
import { safeJson, escapeHtml } from "../src/seo/content";

const asset =
  '<!doctype html><html><head><title>default</title><meta name="description" content="default"></head><body><div id="root"><div class="boot-shell"></div></div><script src="/app.js"></script></body></html>';
let mf: Miniflare;
const call = (path: string, method = "GET") => mf.dispatchFetch(`https://example.test${path}`, { method, redirect: "manual" });

async function worker(bindings: Record<string, string>) {
  const instance = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      // The bundled snapshot is read as of its collection, whatever today's date is.
      script: await workerScript(undefined, { now: FIXTURE_NOW }),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings,
      serviceBindings: {
        ASSETS: async () => new Response(asset, { headers: { "Content-Type": "text/html" } }),
      },
    }),
  );
  const db = await instance.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
  return instance;
}

before(async () => {
  mf = await worker({ PUBLIC_SITE: "true" });
});
after(async () => mf?.dispose());

const PAGES = ["/", "/apps/chatgpt", "/apps/chatgpt/plus-year", "/apps/gemini", "/regions", "/regions/tr", "/changes", "/tiers/entry", "/tiers/main", "/tiers/top", "/data-health", "/planner", "/map", "/map/claude", "/map/chatgpt/plus-year", "/about", "/guide", "/developers"];

test("production aliases redirect pages while preserving paths and leave API requests in place", async () => {
  for (const host of ["alias.test", "worker.test"]) {
    const response = await mf.dispatchFetch(`https://${host}/apps/claude?from=old`, { redirect: "manual" });
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), "https://canonical.test/apps/claude?from=old");
    const api = await mf.dispatchFetch(`https://${host}/api/apps`, { redirect: "manual" });
    assert.equal(api.status, 200);
  }
});

test("plain HTTP moves to the canonical HTTPS address; other hosts, such as a local preview, stay", async () => {
  for (const path of ["/", "/en/regions/tr?view=a", "/sku/plus-ios", "/sitemap.xml"]) {
    const response = await mf.dispatchFetch(`http://canonical.test${path}`, { redirect: "manual" });
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get("location"), `https://canonical.test${path}`);
  }
  assert.equal((await mf.dispatchFetch("https://canonical.test/", { redirect: "manual" })).status, 200);
  assert.equal((await mf.dispatchFetch("http://127.0.0.1:8787/", { redirect: "manual" })).status, 200);
});

test("every page renders readable HTML, unique metadata, canonical, OG and public cache", async () => {
  const titles = new Set<string>();
  for (const path of PAGES) {
    const response = await call(path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
    assert.ok(html.includes(`<link rel="canonical" href="https://example.test${path}">`), path);
    assert.match(html, /<meta property="og:title"/);
    assert.match(html, /<meta name="robots" content="index, follow">/);
    assert.equal((html.match(/name="description"/g) || []).length, 1, path);
    assert.doesNotMatch(html, /<title>default<\/title>/);
    titles.add(/<title>(.*?)<\/title>/.exec(html)![1]);
  }
  assert.equal(titles.size, PAGES.length);
});

const jsonLd = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test("pages describe themselves with JSON-LD: breadcrumbs, local-price offers and the data FAQ", async () => {
  const home = jsonLd(await (await call("/")).text());
  assert.deepEqual(home.map((x) => x["@type"]), ["WebSite", "ItemList"]);
  assert.equal(home[1].itemListElement[0].url, "https://example.test/apps/chatgpt");
  assert.equal(home[0].alternateName, "Aibibi");
  assert.deepEqual(home[0].publisher, {
    "@type": "Organization", "@id": "https://example.test/#publisher", name: "AI比比", alternateName: "Aibibi",
    url: "https://example.test/", logo: "https://example.test/icons/icon-512.png",
  });

  const plan = jsonLd(await (await call("/apps/chatgpt/plus-year")).text());
  assert.deepEqual(plan.map((x) => x["@type"]), ["BreadcrumbList", "SoftwareApplication"]);
  assert.deepEqual(
    plan[0].itemListElement.map((c: { item: string }) => c.item),
    ["https://example.test/", "https://example.test/apps/chatgpt", "https://example.test/apps/chatgpt/plus-year"],
  );
  const offers = plan[1].offers as { price: number; priceCurrency: string; eligibleRegion: { name: string }; url: string }[];
  assert.ok(offers.length > 10);
  const us = offers.find((o) => o.eligibleRegion.name === "US")!;
  assert.equal(us.priceCurrency, "USD");
  assert.ok(us.url.startsWith("https://apps.apple.com/us/"));
  assert.ok(offers.every((o) => Number.isFinite(o.price) && /^[A-Z]{3}$/.test(o.priceCurrency)));

  const region = jsonLd(await (await call("/regions/tr")).text());
  assert.equal(region[0].itemListElement.at(-1).item, "https://example.test/regions/tr");
  const about = jsonLd(await (await call("/about")).text());
  assert.equal(about[0]["@type"], "FAQPage");
  assert.ok(about[0].mainEntity.length >= 5);
  assert.deepEqual(jsonLd(await (await call("/apps/cursor")).text()), []);
});

test("tax-exclusive prices are labelled: US without an estimate, Canada with a range and its source", async () => {
  const plan = await (await call("/apps/chatgpt/plus-month")).text();
  assert.match(plan, /(美国|加拿大)、(美国|加拿大)的 App Store 标价不含税/);
  assert.match(plan, /不含税 · 含税约 ¥[\d,.]+–¥[\d,.]+/);
  assert.match(plan, /不含税 · 结账另加销售税/);
  const offers = jsonLd(plan)[1].offers as { eligibleRegion: { name: string }; priceSpecification: { valueAddedTaxIncluded: boolean } }[];
  const included = (code: string) => offers.find((o) => o.eligibleRegion.name === code)!.priceSpecification.valueAddedTaxIncluded;
  assert.deepEqual([included("US"), included("CA"), included("JP")], [false, false, true]);
  const ca = await (await call("/regions/ca")).text();
  assert.match(ca, /按 5%–15% 估算含税价区间/);
  assert.match(ca, /canada\.ca/);
  assert.match(await (await call("/regions/us")).text(), /本站不估算含税价/);
  assert.doesNotMatch(await (await call("/regions/jp")).text(), /不含税/);
});

test("a yearly plan page compares each region with twelve months of the monthly plan", async () => {
  const html = await (await call("/apps/chatgpt/plus-year")).text();
  assert.match(html, /<th>年付对比月付<\/th>/);
  assert.match(html, /比月付(省|贵) \d+%/);
  assert.doesNotMatch(await (await call("/apps/chatgpt/plus-month")).text(), /年付对比月付/);
});

test("the planner renders the state of its query string and keeps /planner as the canonical", async () => {
  const response = await call("/planner?tier=top&apps=chatgpt:pro200-month,claude&regions=tr,ng,us");
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes('<link rel="canonical" href="https://example.test/planner">'));
  assert.match(html, /顶配档 · 月付 · 地区限 美国、土耳其、尼日利亚/);
  assert.match(html, /ChatGPT Pro 200 月付/);
  assert.match(html, /<time datetime="[^"]+">\d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC\+8\)<\/time><br><a href="https:\/\/apps\.apple\.com\//);
  const initial = JSON.parse(/<script type="application\/json" id="initial-data">(.*?)<\/script>/.exec(html)![1]);
  assert.deepEqual(Object.keys(initial), ["/api/tiers/top"]);
  assert.deepEqual(jsonLd(html)[0].itemListElement.at(-1).item, "https://example.test/planner");
  // Hostile query values are dropped, never echoed.
  const hostile = await (await call("/planner?tier=%3Cscript%3E&apps=%3Cimg%3E&regions=%22%3E")).text();
  assert.doesNotMatch(hostile, /<img>|<script>alert|%3C/);
  assert.match(hostile, /主力档 · 月付 · 不限地区/);
  assert.match(hostile, /还没有选择 App/);
});

test("server text is kept for crawlers behind the styled boot shell", async () => {
  for (const path of PAGES) {
    const html = await (await call(path)).text();
    assert.match(html, /<div id="root"><div class="boot-shell"><\/div><div class="ssr-fallback"><main><h1>/, path);
  }
});

test("missing apps, plans and regions are real 404s for GET and HEAD", async () => {
  for (const path of ["/apps/cursor", "/apps/chatgpt/nope", "/regions/zz", "/tiers/nope", "/map/cursor", "/map/chatgpt/nope"]) {
    const response = await call(path);
    assert.equal(response.status, 404);
    assert.match(await response.text(), /页面不存在/);
    const head = await call(path, "HEAD");
    assert.equal(head.status, 404);
    assert.equal(await head.text(), "");
  }
});

test("unknown paths return the app shell with 404 and are not indexed", async () => {
  for (const path of ["/nonexistent", "/apps", "/apps/a/b/c", "/regions/tr/x", "/tiers/main/x"]) {
    const response = await call(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.match(await response.text(), /<div id="root">/);
  }
});

test("former shop and official-price URLs redirect permanently", async () => {
  for (const [from, to] of [
    ["/official", "/"],
    ["/official/gemini", "/apps/gemini"],
    ["/c/gpt", "/apps/chatgpt"],
    ["/c/claude", "/apps/claude"],
    ["/c/grok", "/apps/grok"],
    ["/c/perplexity", "/apps/perplexity"],
    ["/c/cursor", "/"],
    ["/sku/plus-month", "/"],
    ["/shops", "/"],
    ["/shop/S1", "/"],
    ["/favorites", "/"],
    ["/search?q=plus", "/"],
    ["/admin/reviews", "/"],
    ["/tiers", "/tiers/main"],
  ]) {
    const response = await call(from);
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.get("location"), `https://example.test${to}`, from);
  }
  assert.equal((await call("/shopping")).status, 404);
});

test("the sitemap lists every app, plan and region page with the time its prices changed; robots excludes the API", async () => {
  const response = await call("/sitemap.xml");
  const xml = await response.text();
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=3600");
  for (const path of ["/", "/regions", "/changes", "/data-health", "/planner", "/map", "/map/claude", "/tiers/entry", "/tiers/main", "/tiers/top", "/about", "/apps/claude", "/apps/claude/ultra-month", "/regions/cn"])
    assert.ok(xml.includes(`<loc>https://example.test${path}</loc>`), path);
  assert.match(xml, /<lastmod>\d{4}-\d{2}-\d{2}T/);
  // A region without any price has no change to date, and neither do the explanatory pages.
  for (const path of ["/about", "/developers"])
    assert.ok(!xml.includes(`<loc>https://example.test${path}</loc><lastmod>`), path);
  assert.doesNotMatch(xml, /official|\/shops|\/sku/);
  const robots = await (await call("/robots.txt")).text();
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/example.test\/sitemap.xml/);
});

test("untrusted text and script terminators are escaped in readable content and bootstrap", () => {
  const value = '</script><script>alert(1)</script>  <img onerror="x">';
  assert.ok(!safeJson({ value }).includes("</script>"));
  assert.ok(!safeJson({ value }).includes(" "));
  assert.deepEqual(JSON.parse(safeJson({ value })), { value });
  assert.equal(escapeHtml('<a href="x">\'&'), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
});

test("a private preview is not indexed, not publicly cached and blocks sitemap discovery", async () => {
  const privateMf = await worker({ PUBLIC_SITE: "false", EDGE_CACHE_SECONDS: "300" });
  try {
    const page = await privateMf.dispatchFetch("https://example.test/apps/chatgpt");
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("Cache-Control"), "private, no-store");
    assert.equal(page.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(page.headers.get("X-Cache"), null);
    assert.match(await page.text(), /<meta name="robots" content="noindex, nofollow">/);
    assert.equal(await (await privateMf.dispatchFetch("https://example.test/robots.txt")).text(), "User-agent: *\nDisallow: /\n");
    assert.equal((await privateMf.dispatchFetch("https://example.test/sitemap.xml")).status, 404);
  } finally {
    await privateMf.dispose();
  }
});

test("every server-rendered page path reaches the Worker before static assets", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const list = config.match(/"run_worker_first":\s*\[([^\]]*)\]/)![1];
  const patterns = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const covered = (path: string) =>
    patterns.some((p) => (p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p));
  for (const path of [...PAGES, "/tiers", "/feed.xml", "/sitemap.xml", "/api/changes", "/api/tiers/main", "/api/data-health"]) assert.ok(covered(path), path);
});
