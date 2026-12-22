/**
 * English site: routing, language alternates, sitemap and feed, and that the
 * English pages carry the same data as the Chinese ones with English words.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { FIXTURE_NOW, workerScript } from "./helpers/worker";
import bundled from "../shared/official-prices.json" with { type: "json" };
import { appDetail, appsResponse, regionDetail, regionsResponse, type Snapshot } from "../shared/app-prices";
import { tierResponse, TIERS } from "../shared/plan-tiers";
import { failureReason, healthReasonEn, healthResponse } from "../shared/data-health";
import { planName, tierLabel } from "../shared/app-store-meta";
import { localizeHref, localizeLinks, localePath, splitLang, formatTime } from "../shared/i18n";
import { REGION_NAMES_EN, TAX_NOTES_EN, TIERS_EN, localize } from "../shared/names-en";
import { shareCard, weeklyCard } from "../shared/share-card";
import { PRICE_CARD_TEXTS, PriceCard } from "../web/components/price-card";

const data = bundled as unknown as Snapshot;
const NOW = FIXTURE_NOW;
const CJK = /[\u4e00-\u9fff]/;
const config = JSON.parse(readFileSync(new URL("../../config/app-store.json", import.meta.url), "utf8"));

/* ------------------------------------------------------------ routing */

test("paths split into a language and the page path; English pages live under /en/", () => {
  assert.deepEqual(splitLang("/"), { lang: "zh", path: "/" });
  assert.deepEqual(splitLang("/apps/claude"), { lang: "zh", path: "/apps/claude" });
  assert.deepEqual(splitLang("/en/"), { lang: "en", path: "/" });
  assert.deepEqual(splitLang("/en"), { lang: "en", path: "/" });
  assert.deepEqual(splitLang("/en/apps/claude/pro-month"), { lang: "en", path: "/apps/claude/pro-month" });
  // Not a language prefix.
  assert.deepEqual(splitLang("/english"), { lang: "zh", path: "/english" });
  assert.equal(localePath("en", "/"), "/en/");
  assert.equal(localePath("en", "/regions/tr"), "/en/regions/tr");
  assert.equal(localePath("zh", "/regions/tr"), "/regions/tr");
});

test("English links prefix pages and the feed only; data, files and other sites keep their address", () => {
  for (const [from, to] of [
    ["/", "/en/"],
    ["/apps/chatgpt/plus-month", "/en/apps/chatgpt/plus-month"],
    ["/planner?tier=top&apps=claude", "/en/planner?tier=top&apps=claude"],
    ["/tiers", "/en/tiers"],
    ["/regions#asia", "/en/regions#asia"],
    ["/feed.xml", "/en/feed.xml"],
    ["/en/about", "/en/about"],
    ["/api/apps", "/api/apps"],
    ["/data/prices.csv", "/data/prices.csv"],
    ["/embed/chatgpt/plus-month", "/embed/chatgpt/plus-month"],
    ["/apps/chatgpt/og.png", "/apps/chatgpt/og.png"],
    ["/brand/favicon.svg", "/brand/favicon.svg"],
    ["https://apps.apple.com/us/app/x", "https://apps.apple.com/us/app/x"],
    ["//evil.test/apps", "//evil.test/apps"],
    ["#api", "#api"],
  ])
    assert.equal(localizeHref("en", from), to, from);
  assert.equal(localizeHref("zh", "/apps/claude"), "/apps/claude");
  assert.equal(
    localizeLinks("en", '<a href="/apps/x">x</a><a href="/planner?tier=top&amp;apps=y">p</a><a href="https://a.test/">a</a>'),
    '<a href="/en/apps/x">x</a><a href="/en/planner?tier=top&amp;apps=y">p</a><a href="https://a.test/">a</a>',
  );
});

/* ---------------------------------------------------------- names */

test("every configured region and tier has an English name, and English data has no Chinese names", () => {
  for (const region of config.regions) assert.ok(REGION_NAMES_EN[region.code], region.code);
  for (const region of config.regions.filter((r: { tax?: unknown }) => r.tax)) assert.ok(TAX_NOTES_EN[region.code], region.code);
  for (const tier of TIERS) assert.ok(TIERS_EN[tier.id], tier.id);
  const en = localize(data, "en");
  for (const region of en.regions) assert.doesNotMatch(region.name, CJK, region.code);
  for (const plan of en.plans) {
    assert.doesNotMatch(plan.label, CJK, plan.id);
    assert.doesNotMatch(planName(plan, "en"), CJK, plan.id);
  }
  assert.doesNotMatch(en.source, CJK);
  // Prices, codes and times are untouched; the Chinese snapshot is not modified.
  assert.deepEqual(en.prices, data.prices);
  assert.equal(data.regions.find((r) => r.code === "tr")!.name, "土耳其");
  assert.equal(en.regions.find((r) => r.code === "tr")!.name, "Turkey");
  assert.equal(planName({ id: "plus-year", label: "ChatGPT Plus 年付", period: "year" }, "en"), "ChatGPT Plus yearly");
  assert.equal(planName({ id: "plus-month", label: "ChatGPT Plus", period: "month" }, "en"), "ChatGPT Plus monthly");
  assert.equal(tierLabel({ id: "main", name: "主力" }, "en"), "Standard tier");
  assert.equal(tierLabel({ id: "main", name: "主力" }), "主力档");
});

test("the browser's localized API reads equal the server's English responses, with no Chinese left", () => {
  const en = localize(data, "en");
  const pairs: [string, unknown, unknown][] = [
    ["apps", appsResponse(data, NOW), appsResponse(en, NOW)],
    ["app", appDetail(data, "chatgpt", NOW), appDetail(en, "chatgpt", NOW)],
    ["regions", regionsResponse(data, NOW), regionsResponse(en, NOW)],
    ["region", regionDetail(data, "ca", NOW), regionDetail(en, "ca", NOW)],
    ["tier", tierResponse(data, "main", NOW), tierResponse(en, "main", NOW)],
  ];
  for (const [name, zh, server] of pairs) {
    // The browser localizes what the API returns; the server localizes again what it embeds.
    assert.deepEqual(localize(zh, "en"), localize(server, "en"), name);
    // Names, tax notes, tier names and reasons are English (App names, prices and URLs are not words).
    const strings = JSON.stringify(localize(zh, "en"))
      .match(/"(?:name|label|note|summary|reason|source)":"[^"]*"/g)!;
    for (const s of strings) assert.doesNotMatch(s, CJK, `${name}: ${s}`);
  }
  // Health issues are ordered by Chinese region names, so English pages translate the Chinese response.
  const health = JSON.stringify(localize(healthResponse(data, NOW), "en")).match(/"(?:name|label|reason|source)":"[^"]*"/g)!;
  for (const s of health) assert.doesNotMatch(s, CJK, s);
  // Localizing twice changes nothing.
  const once = localize(appsResponse(data, NOW), "en");
  assert.deepEqual(localize(once, "en"), once);
});

test("every data-health reason has an English version", () => {
  const errors = [undefined, "timed out", "HTTP Error 429: Too Many Requests", "HTTP Error 503: x", "connection reset", "返回了其他地区或页面", "没有应用内购买", "weird"];
  const reasons = [
    ...errors.map(failureReason),
    ...errors.map((e) => `${failureReason(e)}；保留上次价格，不参与排行`),
    "超过 7 天没有取得新价格",
    "页面上同一套餐有多个不同价格，不猜测取哪个",
    "App Store 页面的应用内购买列表里没有这个套餐",
    "还没有采集过这个页面",
  ];
  for (const reason of reasons) assert.doesNotMatch(healthReasonEn(reason), CJK, reason);
  assert.equal(healthReasonEn("App Store 返回 HTTP 503；保留上次价格，不参与排行"), "The App Store returned HTTP 503; the last price is kept but not ranked");
});

test("English observation times are UTC; Chinese ones stay in UTC+8", () => {
  assert.equal(formatTime("2026-12-18T09:04:00Z", "en"), "2026-12-18 09:04 UTC");
  assert.equal(formatTime("2026-12-18T09:04:00Z", "zh"), "2026-12-18 17:04 (UTC+8)");
});

test("price cards and share images speak English when asked", () => {
  const board = appDetail(localize(data, "en"), "chatgpt", NOW)!.plans.find((b) => b.plan.id === "plus-month")!;
  const html = renderToStaticMarkup(
    React.createElement(PriceCard, { price: board.prices[1], currency: "USD", total: board.prices.length, text: PRICE_CARD_TEXTS.en }),
  );
  assert.match(html, /vs US|US baseline/);
  assert.match(html, /Collected \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
  assert.doesNotMatch(html, CJK);
  const card = shareCard("lowest", { board, currency: "USD", fxSource: "open.er-api.com", lang: "en" })!;
  assert.match(card.kicker, /lowest worldwide/);
  assert.doesNotMatch(JSON.stringify(card), CJK);
  const week = weeklyCard(
    [{ ...board.prices[0], at: new Date(NOW - 86_400_000).toISOString(), pct: -10, app: { id: "chatgpt", name: "ChatGPT" }, plan: board.plan } as never],
    NOW,
    "en",
  )!;
  assert.match(week.headline, /^1 price change$/);
  assert.doesNotMatch(JSON.stringify(week), CJK);
});

/* --------------------------------------------------------- the Worker */

const asset =
  '<!doctype html><html lang="zh-CN"><head><title>default</title><meta name="description" content="default"></head><body><div id="root"><div class="boot-shell"><b class="brand-wordmark">AI比比</b></div></div><script src="/app.js"></script></body></html>';
let mf: Miniflare;
const call = (path: string, method = "GET") => mf.dispatchFetch(`https://example.test${path}`, { method, redirect: "manual" });
const ORIGIN = "https://example.test";

before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      // The bundled snapshot is read as of its collection, whatever today's date is.
      script: await workerScript(undefined, { now: FIXTURE_NOW }),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings: { PUBLIC_SITE: "true" },
      serviceBindings: { ASSETS: async () => new Response(asset, { headers: { "Content-Type": "text/html" } }) },
    }),
  );
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
});
after(async () => mf?.dispose());

const PAGES = ["/", "/apps/chatgpt", "/apps/chatgpt/plus-year", "/regions", "/regions/ca", "/changes", "/tiers/entry", "/tiers/main", "/tiers/top", "/data-health", "/planner", "/map", "/map/claude", "/map/chatgpt/plus-year", "/about", "/guide", "/developers"];
const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const alternates = (html: string) =>
  [...head(html).matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);
const jsonLd = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const initial = (html: string) =>
  JSON.parse(/<script type="application\/json" id="initial-data">(.*?)<\/script>/.exec(html)![1]);
const fallback = (html: string) => /<div class="ssr-fallback"><main>(.*?)<\/main><\/div>/s.exec(html)![1];

test("every page exists in English with html lang, canonical and hreflang alternates in both languages", async () => {
  const titles = new Set<string>();
  for (const path of PAGES) {
    const en = localePath("en", path);
    const expected = [
      ["zh-CN", ORIGIN + path],
      ["en", ORIGIN + en],
      ["x-default", ORIGIN + path],
    ];
    for (const [address, lang] of [[path, "zh-CN"], [en, "en"]]) {
      const response = await call(address);
      assert.equal(response.status, 200, address);
      assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
      const html = await response.text();
      assert.match(html, new RegExp(`<html lang="${lang}">`), address);
      assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN}${address}">`), address);
      assert.deepEqual(alternates(html), expected, address);
      assert.match(html, /<meta name="robots" content="index, follow">/);
      titles.add(/<title>(.*?)<\/title>/.exec(html)![1]);
    }
  }
  // Every page and language has its own title.
  assert.equal(titles.size, PAGES.length * 2);
});

test("English pages are written in English with the same data, English links and UTC times", async () => {
  for (const path of PAGES) {
    const html = await (await call(localePath("en", path))).text();
    const title = /<title>(.*?)<\/title>/.exec(html)![1];
    const description = /<meta name="description" content="([^"]*)">/.exec(html)![1];
    assert.doesNotMatch(title, CJK, path);
    assert.match(title, / · Aibibi$/, path);
    assert.doesNotMatch(description, CJK, path);
    const text = fallback(html);
    // Page links stay in English; data downloads, App Store pages and the embed keep their address.
    for (const [, href] of text.matchAll(/href="(\/[^"]*)"/g))
      assert.ok(/^\/(en\/|data\/|embed\/)/.test(href), `${path}: ${href}`);
    assert.doesNotMatch(text, /\(UTC\+8\)/, path);
    // No Chinese words except the embed snippet (the embedded table is Chinese).
    const words = text.replace(/<pre><code>.*?<\/code><\/pre>/s, "");
    assert.doesNotMatch(words, CJK, `${path}: ${CJK.exec(words) && words.slice(Math.max(0, words.search(CJK) - 60), words.search(CJK) + 40)}`);
  }
  const plan = await (await call("/en/apps/chatgpt/plus-month")).text();
  assert.match(plan, /<h1>ChatGPT Plus monthly App Store prices by region<\/h1>/);
  assert.match(plan, /\$[\d,.]+ \(excl\. tax\)/);
  assert.match(plan, /excl\. tax · about \$[\d,.]+–\$[\d,.]+ with tax/);
  assert.match(plan, /<time datetime="[^"]+">\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC<\/time>/);
  assert.match(plan, /<a href="\/en\/regions\/tr">Turkey<\/a>/);
  // Same ranking as the Chinese page: the same regions in the same order.
  const order = (html: string) => [...fallback(html).matchAll(/<th scope="row"><a href="(?:\/en)?\/regions\/([a-z]{2})">/g)].map((m) => m[1]);
  assert.deepEqual(order(plan), order(await (await call("/apps/chatgpt/plus-month")).text()));
  const region = await (await call("/en/regions/ca")).text();
  assert.match(region, /App Store list prices in Canada exclude tax: GST\/HST is added at checkout/);
  assert.match(region, /from 5%–15%/);
  const tier = await (await call("/en/tiers/main")).text();
  assert.match(tier, /<h1>Standard tier AI subscriptions side by side<\/h1>/);
  const planner = await (await call("/en/planner?tier=top&apps=chatgpt:pro200-month,claude&regions=tr,ng,us")).text();
  assert.match(planner, /Top tier · monthly · regions: United States, Turkey, Nigeria/);
  assert.ok(planner.includes(`<link rel="canonical" href="${ORIGIN}/en/planner">`));
  const health = await (await call("/en/data-health")).text();
  assert.match(health, /<h1>Data health<\/h1>/);
  const about = await (await call("/en/about")).text();
  assert.match(about, /<h2>Where the prices come from<\/h2>/);
});

test("English pages embed English data for the browser and describe themselves in English JSON-LD", async () => {
  const plan = await (await call("/en/apps/chatgpt/plus-year")).text();
  const data = initial(plan)["/api/apps/chatgpt"];
  assert.equal(data.plans.find((b: { plan: { id: string } }) => b.plan.id === "plus-year").plan.label, "ChatGPT Plus yearly");
  assert.ok(data.plans[0].prices.every((p: { name: string }) => !CJK.test(p.name)));
  const ld = jsonLd(plan);
  assert.deepEqual(
    ld[0].itemListElement.map((c: { item: string; name: string }) => [c.item, c.name]),
    [
      [`${ORIGIN}/en/`, "Aibibi"],
      [`${ORIGIN}/en/apps/chatgpt`, "ChatGPT"],
      [`${ORIGIN}/en/apps/chatgpt/plus-year`, "ChatGPT Plus yearly"],
    ],
  );
  assert.equal(ld[1].inLanguage, "en");
  assert.equal(ld[1].url, `${ORIGIN}/en/apps/chatgpt/plus-year`);
  assert.equal(ld[1].offers[0].name, "ChatGPT Plus yearly");
  // Offers keep the local list price and the original observation time.
  const zh = jsonLd(await (await call("/apps/chatgpt/plus-year")).text())[1];
  assert.deepEqual(
    ld[1].offers.map((o: { price: number; priceCurrency: string; validFrom: string }) => [o.price, o.priceCurrency, o.validFrom]),
    zh.offers.map((o: { price: number; priceCurrency: string; validFrom: string }) => [o.price, o.priceCurrency, o.validFrom]),
  );
  const home = jsonLd(await (await call("/en/")).text());
  assert.equal(home[0].inLanguage, "en");
  assert.equal(home[0].url, `${ORIGIN}/en/`);
  assert.equal(home[1].itemListElement[0].url, `${ORIGIN}/en/apps/chatgpt`);
  const faq = jsonLd(await (await call("/en/about")).text())[0];
  assert.equal(faq["@type"], "FAQPage");
  assert.ok(faq.mainEntity.every((q: { name: string }) => !CJK.test(q.name)));
});

test("English pages reuse the Chinese share image and point at the English feed", async () => {
  const en = await (await call("/en/apps/chatgpt/plus-month")).text();
  const zh = await (await call("/apps/chatgpt/plus-month")).text();
  const image = (html: string) => /<meta property="og:image" content="([^"]+)">/.exec(html)![1];
  assert.equal(image(en), image(zh));
  assert.ok(image(en).startsWith(`${ORIGIN}/apps/chatgpt/plus-month/og.png?v=`));
  assert.match(en, /<meta property="og:locale" content="en_US">/);
  assert.match(zh, /<meta property="og:locale" content="zh_CN">/);
  assert.ok(en.includes(`type="application/rss+xml" title="Aibibi · App Store price changes" href="${ORIGIN}/en/feed.xml"`));
  assert.ok(zh.includes(`href="${ORIGIN}/feed.xml"`));
});

test("English addresses redirect and 404 like the Chinese ones", async () => {
  for (const [from, to] of [
    ["/en", "/en/"],
    ["/en?utm_source=x", "/en/?utm_source=x"],
    ["/en/tiers", "/en/tiers/main"],
  ]) {
    const response = await call(from);
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.get("location"), ORIGIN + to, from);
  }
  for (const path of ["/en/apps/cursor", "/en/regions/zz", "/en/tiers/nope", "/en/map/chatgpt/nope"]) {
    const response = await call(path);
    assert.equal(response.status, 404, path);
    const html = await response.text();
    assert.match(html, /<html lang="en">/);
    assert.match(html, /Page not found/);
    assert.match(html, /<a href="\/en\/">Back to the home page<\/a>/);
    assert.deepEqual(alternates(html), []);
  }
  for (const path of ["/en/nonexistent", "/en/apps", "/en/en/apps/claude"]) {
    const response = await call(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.match(await response.text(), /<html lang="en">/);
  }
});

test("the sitemap lists both languages with alternates; the English feed is in English", async () => {
  const xml = await (await call("/sitemap.xml")).text();
  assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  // Plan-level maps are not listed in either language.
  for (const path of PAGES.filter((p) => p !== "/map/chatgpt/plus-year")) {
    assert.ok(locs.includes(ORIGIN + path), path);
    assert.ok(locs.includes(ORIGIN + localePath("en", path)), path);
  }
  assert.equal(locs.filter((l) => l.startsWith(`${ORIGIN}/en/`)).length * 2, locs.length);
  const entry = /<url><loc>https:\/\/example\.test\/en\/regions\/tr<\/loc>.*?<\/url>/.exec(xml)![0];
  assert.ok(entry.includes(`<xhtml:link rel="alternate" hreflang="zh-CN" href="${ORIGIN}/regions/tr"/>`));
  assert.ok(entry.includes(`<xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}/en/regions/tr"/>`));
  assert.ok(entry.includes(`<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/regions/tr"/>`));

  const feed = await call("/en/feed.xml");
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get("Content-Type")!, /application\/rss\+xml/);
  const rss = await feed.text();
  assert.match(rss, /<language>en<\/language>/);
  assert.match(rss, /<title>Aibibi · App Store price changes<\/title>/);
  assert.ok(rss.includes(`<atom:link href="${ORIGIN}/en/feed.xml" rel="self"`));
  assert.ok(rss.includes(`<link>${ORIGIN}/en/</link>`));
  assert.match(await (await call("/feed.xml")).text(), /<language>zh-CN<\/language>/);
});

test("the Worker answers English pages and the English feed before static assets", () => {
  const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const list = wrangler.match(/"run_worker_first":\s*\[([^\]]*)\]/)![1];
  const patterns = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const covered = (path: string) =>
    patterns.some((p) => (p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p));
  for (const path of ["/en", "/en/", "/en/feed.xml", "/en/tiers", ...PAGES.map((p) => localePath("en", p))])
    assert.ok(covered(path), path);
});

test("the boot shell carries the site name of the page's language", async () => {
  const name = async (path: string) => /class="brand-wordmark">([^<]*)</.exec(await (await call(path)).text())![1];
  assert.deepEqual(await Promise.all(["/en/", "/en/regions/tr", "/en/nope", "/", "/regions/tr"].map(name)), [
    "Aibibi", "Aibibi", "Aibibi", "AI比比", "AI比比",
  ]);
});
