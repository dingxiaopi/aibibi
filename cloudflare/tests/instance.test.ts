import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { FIXTURE_NOW, workerScript } from "./helpers/worker";
import type { AppDetailResponse } from "../shared/app-prices";
// @ts-expect-error Shared CLI modules are plain JavaScript.
import { loadSiteConfig } from "../scripts/lib/instance.mjs";

test("public site defaults disable analytics; local overrides contain only public fields", () => {
  const directory = mkdtempSync(join(tmpdir(), "aibibi-site-"));
  try {
    const path = join(directory, "site.json");
    writeFileSync(path, JSON.stringify({ name: "My comparison", url: "https://compare.example", secret: "do-not-bundle" }));
    const site = loadSiteConfig({ BIJIA_SITE_CONFIG: path });
    assert.equal(site.name, "My comparison");
    assert.equal(site.nameEn, "My comparison"); // never this project's own English name
    assert.equal(site.analyticsScript, "");
    assert.equal(site.analyticsId, "");
    assert.equal(site.secret, undefined);
    writeFileSync(path, JSON.stringify({ url: "https://compare.example/path" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /origin/);
    writeFileSync(path, JSON.stringify({ analyticsScript: "http://tracking.example/script.js" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /HTTPS/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("operator links are off by default and validated when set", () => {
  const directory = mkdtempSync(join(tmpdir(), "aibibi-site-"));
  try {
    const path = join(directory, "site.json");
    writeFileSync(path, JSON.stringify({}));
    const site = loadSiteConfig({ BIJIA_SITE_CONFIG: path });
    assert.equal(site.telegramGroup, "");
    assert.equal(site.siteNetwork, "");
    writeFileSync(path, JSON.stringify({ telegramGroup: "https://t.me/+abc", telegramQr: "/brand/qr.png", siteNetwork: "https://example.com/sites.json" }));
    assert.equal(loadSiteConfig({ BIJIA_SITE_CONFIG: path }).telegramQr, "/brand/qr.png");
    writeFileSync(path, JSON.stringify({ siteNetwork: "http://example.com/sites.json" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /HTTPS/);
    writeFileSync(path, JSON.stringify({ telegramQr: "https://example.com/qr.png" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /local asset/);
    assert.deepEqual([site.sameAs, site.indexNowKey], [[], ""]);
    writeFileSync(path, JSON.stringify({ sameAs: ["http://example.com/me"] }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /sameAs/);
    writeFileSync(path, JSON.stringify({ indexNowKey: "../../secret" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /indexNowKey/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("demo instances render the bundled App Store snapshot but are never indexed", async () => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: await workerScript({ demo: true, name: "Demo instance" }),
    compatibilityDate: "2026-10-13", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "instance-demo-test" }, bindings: { PUBLIC_SITE: "true" },
    serviceBindings: { ASSETS: async () => new Response('<html><head><title>default</title></head><body><div id="root"></div></body></html>',
      { headers: { "Content-Type": "text/html" } }) },
    outboundService: async () => { throw Error("No live store access in demo tests"); },
  }));
  try {
    const db = await mf.getD1Database("DB");
    for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
      await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
    const data = await (await mf.dispatchFetch("https://demo.test/api/apps")).json() as { apps: { id: string }[] };
    assert.deepEqual(data.apps.map((app) => app.id), ["chatgpt", "claude", "gemini", "grok", "perplexity", "copilot", "poe", "mistral", "characterai"]);
    const page = await (await mf.dispatchFetch("https://demo.test/")).text();
    assert.match(page, /Demo instance/);
    assert.match(page, /noindex, nofollow/);
    assert.equal(await (await mf.dispatchFetch("https://demo.test/robots.txt")).text(), "User-agent: *\nDisallow: /\n");
  } finally {
    await mf.dispose();
  }
});

/** A Worker over the bundled snapshot whose clock reads `now`. */
async function snapshotWorker(site: Record<string, unknown>, now: number) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: await workerScript(site, { now }),
    compatibilityDate: "2026-10-13", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: crypto.randomUUID() }, bindings: { PUBLIC_SITE: "true" },
    serviceBindings: { ASSETS: async () => new Response('<html><head><title>default</title></head><body><div id="root"></div></body></html>',
      { headers: { "Content-Type": "text/html" } }) },
    outboundService: async () => { throw Error("No live store access in demo tests"); },
  }));
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
  return mf;
}
const reasons = (detail: AppDetailResponse) =>
  new Set(detail.plans.flatMap((board) => board.excluded.map((e) => e.reason)));
const counted = (detail: AppDetailResponse) => detail.plans.reduce((sum, board) => sum + board.prices.length, 0);

test("a demo judges the bundled snapshot as of its collection, even long after it was committed", async () => {
  const later = FIXTURE_NOW + 60 * 86_400_000;
  const demo = await snapshotWorker({ demo: true }, later);
  const live = await snapshotWorker({ demo: false }, later);
  try {
    const shown = await (await demo.dispatchFetch("https://demo.test/api/apps/chatgpt")).json() as AppDetailResponse;
    assert.ok(counted(shown) > 0);
    assert.ok(!reasons(shown).has("stale"));
    // Observation times are the original ones, not moved to the reference time.
    const bundled = JSON.parse(readFileSync("shared/official-prices.json", "utf8"));
    const original = new Set(bundled.prices.map((p: { observed_at: string }) => p.observed_at));
    for (const board of shown.plans) for (const price of board.prices) assert.ok(original.has(price.observed_at), price.observed_at);
    const page = await (await demo.dispatchFetch("https://demo.test/planner?tier=main")).text();
    assert.doesNotMatch(page, /过期/);
    // A normal site keeps using the real clock: the same snapshot is stale two months later.
    const old = await (await live.dispatchFetch("https://live.test/api/apps/chatgpt")).json() as AppDetailResponse;
    assert.equal(counted(old), 0);
    assert.ok(reasons(old).has("stale"));
  } finally {
    await demo.dispose();
    await live.dispose();
  }
});
