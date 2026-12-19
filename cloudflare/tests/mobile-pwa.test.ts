import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { RankedPrice } from "../shared/app-prices";
import { regionFlag } from "../shared/region-flag";
import { MANIFEST_ICONS, THEME_COLORS, iconSvg, webManifest } from "../shared/web-manifest";
import { PRICE_CARD_TEXT, PriceCard, vsUsLabel, type PriceCardText } from "../web/components/price-card";
import { NARROW_QUERY } from "../web/lib/use-media";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const price = (over: Partial<RankedPrice> = {}): RankedPrice => ({
  code: "tr",
  name: "土耳其",
  currency: "TRY",
  area: "europe",
  rank: 3,
  price: 999.99,
  display_price: "₺999,99",
  cny: 130.63,
  usd: 18.4,
  vs_us: -8,
  observed_at: "2026-12-12T05:35:00Z",
  source_url: "https://apps.apple.com/tr/app/chatgpt/id6448311069",
  mark: null,
  vs_monthly: null,
  ...over,
} as RankedPrice);

test("every configured region gets an emoji flag; malformed codes get none", () => {
  assert.equal(regionFlag("tr"), "🇹🇷");
  assert.equal(regionFlag("US"), "🇺🇸");
  for (const code of ["", "t", "usa", "../", "1a"]) assert.equal(regionFlag(code), "");
  const config = JSON.parse(read("../config/app-store.json"));
  for (const region of config.regions) assert.equal([...regionFlag(region.code)].length, 2, region.code);
});

test("the difference from the US is worded and toned from vs_us only", () => {
  assert.deepEqual(vsUsLabel(price()), { label: "比美区 -8%", tone: "cheaper" });
  assert.deepEqual(vsUsLabel(price({ vs_us: 12 })), { label: "比美区 +12%", tone: "pricier" });
  assert.deepEqual(vsUsLabel(price({ vs_us: 0 })), { label: "比美区 0%", tone: undefined });
  assert.equal(vsUsLabel(price({ code: "us", vs_us: 0 })).label, "美区基准");
  assert.equal(vsUsLabel(price({ vs_us: null })).label, "美区无可比价格");
});

test("a ranking card shows region, flag, local and converted price, the US difference and the observation time", () => {
  const html = renderToStaticMarkup(
    React.createElement(PriceCard, {
      price: price({ mark: "lowest" }),
      currency: "CNY",
      total: 39,
      mine: true,
      aside: React.createElement("button", { className: "star-slot" }, "★"),
    }),
  );
  assert.match(html, /🇹🇷/);
  assert.match(html, /href="\/regions\/tr">土耳其<\/a>/);
  assert.match(html, /（我的地区）/);
  assert.match(html, /₺999,99/);
  assert.match(html, /href="https:\/\/apps\.apple\.com\/tr\//);
  assert.match(html, /¥130\.63/);
  assert.match(html, /比美区 -8%/);
  assert.match(html, /最低/);
  assert.match(html, /<time dateTime="2026-12-12T05:35:00Z">采集于 2026-12-12 13:35 \(UTC\+8\)<\/time>/);
  assert.match(html, /class="star-slot"/);
  assert.match(html, /data-mine="true"/);
});

test("card text is passed in, so another language needs no component changes", () => {
  const english: PriceCardText = {
    vsUs: (pct) => `${pct} vs US`,
    usBase: "US reference",
    noUs: "No US price",
    rank: (rank, total) => `#${rank} of ${total}`,
    observed: "Observed",
    lowest: "Lowest",
    highest: "Highest",
    excludesTax: "excl. tax",
    openStore: "Open the App Store page",
    mine: " (my region)",
    time: (iso) => iso.slice(0, 10),
  };
  assert.deepEqual(Object.keys(english).sort(), Object.keys(PRICE_CARD_TEXT).sort());
  const html = renderToStaticMarkup(
    React.createElement(PriceCard, {
      price: price({ name: "Turkey", tax: { note: "x", source: "y" } } as Partial<RankedPrice>),
      currency: "USD",
      total: 39,
      heading: React.createElement("a", { href: "/apps/chatgpt/plus-month" }, "ChatGPT Plus"),
      text: english,
    }),
  );
  assert.match(html, /-8% vs US/);
  assert.match(html, /#3 of 39/);
  assert.match(html, /Observed 2026-12-12/);
  assert.match(html, /excl\. tax/);
  assert.match(html, /\$18\.40/);
  assert.doesNotMatch(html, /[\u4e00-\u9fff]/, "no Chinese text left in an English card");
});

test("cards switch at the same width as the stylesheet", () => {
  assert.equal(NARROW_QUERY, "(max-width: 640px)");
  assert.match(read("web/pages/app-store.css"), /\.price-cards \{/);
});

test("the web app manifest comes from the site configuration and lists installable icons", () => {
  const site = { name: "AI比比", tagline: "订阅之前，先比比。", description: "说明", favicon: "/brand/favicon.svg" };
  const manifest = webManifest(site);
  assert.equal(manifest.name, "AI比比");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, THEME_COLORS.dark);
  const sizes = manifest.icons.map((i) => `${i.sizes}/${i.purpose}`);
  for (const needed of ["192x192/any", "512x512/any", "512x512/maskable", "any/any"]) assert.ok(sizes.includes(needed), needed);
  for (const shortcut of manifest.shortcuts) assert.match(shortcut.url, /^\/[a-z]+$/);
  // Without an SVG favicon there is nothing to render PNG icons from.
  assert.deepEqual(webManifest({ ...site, favicon: "/favicon.ico" }, undefined, false).icons, []);
  assert.equal(MANIFEST_ICONS.length, 3);
});

test("theme colours match the page background of each theme", () => {
  const css = read("web/styles.css");
  const papers = [...css.matchAll(/--paper:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1].toLowerCase());
  assert.deepEqual(papers, [THEME_COLORS.light, THEME_COLORS.dark]);
});

test("the maskable icon nests the favicon inside the safe zone on its own tile colour", () => {
  const favicon = read("web/static/brand/favicon.svg");
  assert.equal(iconSvg(favicon, false), favicon.replace(/^\s*<\?xml[^>]*>\s*/, ""));
  const maskable = iconSvg(favicon, true);
  assert.match(maskable, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0e1723"\/>/);
  assert.match(maskable, /<svg x="14" y="14" width="72" height="72" xmlns=/);
  assert.equal(
    iconSvg('<svg width="64" height="64" viewBox="0 0 64 64"><circle r="1"/></svg>', true).match(/width=/g)?.length,
    2,
    "the favicon's own size is replaced, not duplicated",
  );
});

test("the page head links the manifest and theme colour, and prices are never cached by a service worker", () => {
  const html = read("web/index.html");
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png" \/>/);
  assert.match(html, /<meta name="theme-color" content="%THEME_DARK%" data-light="%THEME_LIGHT%" data-dark="%THEME_DARK%" \/>/);
  const headers = read("web/static/_headers");
  assert.match(headers, /\/manifest\.webmanifest\n  Cache-Control: public, max-age=86400\n/);
  assert.match(headers, /\/api\/\*\n  Cache-Control: no-store\n/);
  // Deliberately manifest-only (see shared/web-manifest.ts): no worker script, no registration.
  const sources = ["web", "web/components", "web/pages", "web/lib", "web/static"].flatMap((dir) =>
    readdirSync(new URL(dir, root))
      .filter((f) => /\.(tsx?|html|js)$/.test(f))
      .map((f) => read(`${dir}/${f}`)),
  );
  for (const source of sources) assert.doesNotMatch(source, /serviceWorker\s*\.\s*register/);
  for (const name of ["sw.js", "service-worker.js"]) assert.ok(!existsSync(new URL(`web/static/${name}`, root)), name);
});
