import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import bundled from "../shared/official-prices.json";
import type {
  AppDetailResponse,
  AppsResponse,
  RegionDetailResponse,
  RegionsResponse,
  Snapshot,
} from "../shared/app-prices";
import type { TierResponse } from "../shared/plan-tiers";

const TOKEN = "t".repeat(32);
const ORIGIN = "https://example.test";
const asset =
  '<!doctype html><html><head><title>default</title><meta name="description" content="default"></head><body><div id="root"></div></body></html>';
let mf: Miniflare;

/** The bundled observations, re-dated to now so the test does not depend on the calendar. */
function freshSnapshot(): Snapshot {
  const data = structuredClone(bundled) as unknown as Snapshot;
  const now = new Date().toISOString();
  data.collected_at = now;
  for (const row of data.prices) row.observed_at = now;
  for (const mark of data.unavailable ?? []) mark.checked_at = now;
  return data;
}

const push = (data: unknown) =>
  mf.dispatchFetch(`${ORIGIN}/api/collector/official`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
const get = (path: string) => mf.dispatchFetch(ORIGIN + path);
const read = async <T>(path: string) => {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  return (await response.json()) as T;
};
const initialData = (html: string) =>
  JSON.parse(/<script type="application\/json" id="initial-data">(.*?)<\/script>/s.exec(html)![1]);

before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: await workerScript(),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings: { PUBLIC_SITE: "true", COLLECTOR_INGEST_TOKEN: TOKEN },
      serviceBindings: {
        ASSETS: async () => new Response(asset, { headers: { "Content-Type": "text/html" } }),
      },
    }),
  );
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
  const pushed = await push(freshSnapshot());
  assert.equal(pushed.status, 200, await pushed.clone().text());
});
after(() => mf?.dispose());

test("the app list serves every app with their featured plan's cheapest region", async () => {
  const list = await read<AppsResponse>("/api/apps");
  assert.deepEqual(list.apps.map((a) => a.id), ["chatgpt", "claude", "gemini", "grok", "perplexity", "copilot", "poe", "mistral", "characterai"]);
  assert.equal(list.regions, 41);
  const gpt = list.apps[0];
  assert.equal(gpt.featured?.plan.id, "plus-month");
  assert.equal(gpt.featured?.lowest?.code, gpt.featured?.prices[0].code);
  assert.ok(gpt.featured!.prices.length >= 30);
  assert.deepEqual(gpt.unavailable.map((r) => r.code).sort(), ["cn", "hk"]);
});

test("app detail ranks every plan and unknown apps are 404", async () => {
  const detail = await read<AppDetailResponse>("/api/apps/claude");
  assert.deepEqual(detail.plans.map((b) => b.plan.id), ["pro-month", "pro-year", "max-month", "ultra-month"]);
  for (const board of detail.plans) {
    const cny = board.prices.map((p) => p.cny);
    assert.deepEqual(cny, [...cny].sort((a, b) => a - b), board.plan.id);
  }
  assert.equal((await get("/api/apps/cursor")).status, 404);
  assert.equal((await get("/api/apps/Bad_Id")).status, 404);
});

test("region views show which apps are listed in that storefront", async () => {
  const regions = await read<RegionsResponse>("/api/regions");
  assert.equal(regions.regions.length, 41);
  // Mainland China lists none of the first five apps; Copilot sells Microsoft 365 Personal/Family and Mistral sells Vibe Pro there.
  assert.equal(regions.regions.find((r) => r.code === "cn")?.plans, 4);
  const cn = await read<RegionDetailResponse>("/api/regions/cn");
  assert.deepEqual(cn.apps.filter((a) => a.status === "ok").map((a) => a.app.id), ["copilot", "mistral"]);
  const hk = await read<RegionDetailResponse>("/api/regions/hk");
  assert.deepEqual(hk.apps.map((a) => [a.app.id, a.status]), [
    ["chatgpt", "unavailable"],
    ["claude", "unavailable"],
    ["gemini", "ok"],
    ["grok", "ok"],
    ["perplexity", "ok"],
    ["copilot", "ok"],
    ["poe", "ok"],
    ["mistral", "ok"],
    ["characterai", "ok"],
  ]);
  assert.equal((await get("/api/regions/zz")).status, 404);
});

test("app, plan and region pages are server-rendered with their API data embedded", async () => {
  const app = await get("/apps/chatgpt");
  assert.equal(app.status, 200);
  const html = await app.text();
  assert.match(html, /<title>ChatGPT 各地区 App Store 订阅价格对比/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example\.test\/apps\/chatgpt">/);
  assert.match(html, /<table><caption>ChatGPT Plus 月付/);
  assert.match(html, /未上架地区：(中国大陆、中国香港|中国香港、中国大陆)/);
  assert.doesNotMatch(html, /content="default"/);
  const initial = initialData(html);
  // The app page shows its featured plan, so that plan's price history is embedded too.
  assert.deepEqual(Object.keys(initial), ["/api/apps/chatgpt", "/api/apps/chatgpt/plus-month/history"]);
  assert.equal(initial["/api/apps/chatgpt"].app.id, "chatgpt");

  assert.match(html, /<meta name="description" content="ChatGPT Plus 月付 在 \d+ 个地区/);
  const plan = await (await get("/apps/chatgpt/plus-year")).text();
  assert.match(plan, /<title>ChatGPT Plus 年付 哪个区最便宜/);
  assert.match(plan, /约 ¥\d,\d{3}\.\d{2}/);

  const region = await (await get("/regions/hk")).text();
  assert.match(region, /中国香港 App Store 未上架 ChatGPT/);
  assert.ok(initialData(region)["/api/regions/hk"]);

  const regions = await (await get("/regions")).text();
  assert.match(regions, /<h2>亚洲<\/h2>/);
});

test("home and about pages are server-rendered from the App Store data", async () => {
  const home = await get("/");
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /<title>ChatGPT、Claude 等 9 款 AI 订阅哪个区 App Store 最便宜 · /);
  assert.match(html, /<div class="ssr-fallback"><main><h1>/);
  assert.match(html, /<a href="\/apps\/claude\/max-month">Claude Max 月付<\/a>/);
  assert.deepEqual(Object.keys(initialData(html)), ["/api/apps", "/api/regions"]);
  assert.match(html, /值不值得跨区买？/);
  const about = await (await get("/about")).text();
  assert.match(about, /<title>数据说明/);
  assert.match(about, /<h2>价格从哪里来<\/h2>/);
  assert.match(about, /<h2>Copilot 为什么是 Microsoft 365 套餐<\/h2>/);
});

test("a tier lists each app's plans of that tier with full boards; the page shows one region side by side", async () => {
  const main = await read<TierResponse>("/api/tiers/main");
  assert.deepEqual(main.tiers.map((t) => t.id), ["entry", "main", "top"]);
  assert.equal(main.regions.length, 41);
  assert.deepEqual(main.apps.map((a) => [a.app.id, a.plans.map((b) => b.plan.id)]), [
    ["chatgpt", ["plus-month", "plus-year"]],
    ["claude", ["pro-month", "pro-year"]],
    ["gemini", ["pro-month"]],
    ["grok", ["supergrok-month", "supergrok-year"]],
    ["perplexity", ["pro-month", "pro-year"]],
    ["copilot", ["premium-month", "premium-year"]],
    ["poe", ["plus-month", "plus-year"]],
    ["mistral", ["pro-month", "pro-year"]],
    ["characterai", ["plus-month", "plus-year"]],
  ]);
  const gpt = main.apps[0].plans[0];
  assert.deepEqual(gpt.excluded.filter((e) => e.reason === "unavailable").map((e) => e.code).sort(), ["cn", "hk"]);
  const entry = await read<TierResponse>("/api/tiers/entry");
  assert.deepEqual(entry.apps.find((a) => a.app.id === "claude")!.plans, []);
  assert.equal((await get("/api/tiers/nope")).status, 404);
  assert.equal((await get("/api/tiers")).status, 404);

  const page = await get("/tiers/main");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>主力档 AI 订阅横向对比/);
  assert.match(html, /<h2>美国 · 月付并排价格<\/h2>/);
  assert.match(html, /<h2>美国 · 年付并排价格<\/h2>/);
  assert.match(html, /<a href="\/apps\/claude\/pro-month">Claude Pro 月付<\/a><\/th><td>\$20\.00（不含税）/);
  assert.match(html, /<h2>每个套餐最便宜的地区<\/h2>/);
  assert.match(html, /<a href="\/tiers\/top">顶配档<\/a>/);
  assert.deepEqual(Object.keys(initialData(html)), ["/api/tiers/main"]);
  const entryHtml = await (await get("/tiers/entry")).text();
  assert.match(entryHtml, /Claude、Perplexity、Mistral Vibe没有入门档月付套餐/);
  const home = await (await get("/")).text();
  assert.match(home, /<a href="\/tiers\/main">主力档<\/a>/);
});

test("former official-price pages redirect permanently to the app pages", async () => {
  for (const [from, to] of [
    ["/official", "/"],
    ["/official/claude", "/apps/claude"],
  ]) {
    const response = await mf.dispatchFetch(ORIGIN + from, { redirect: "manual" });
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.get("location"), ORIGIN + to);
  }
});

test("unknown app, plan or region pages are 404 and not indexed", async () => {
  for (const path of ["/apps/cursor", "/apps/chatgpt/nope", "/regions/zz"]) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
    assert.match(await response.text(), /noindex, nofollow/);
  }
});

test("a push referencing unknown apps or regions in its not-listed markers is refused", async () => {
  const data = freshSnapshot();
  data.unavailable = [{ app: "cursor", region: "us" }];
  assert.equal((await push(data)).status, 400);
  data.unavailable = [{ app: "chatgpt", region: "zz" }];
  assert.equal((await push(data)).status, 400);
});
