import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import type { Snapshot } from "../shared/app-prices";
import bundled from "../shared/official-prices.json";
import {
  failureReason,
  healthMeta,
  healthResponse,
  issueCount,
  type DataHealthResponse,
} from "../shared/data-health";

const NOW = Date.parse("2026-12-18T00:00:00Z");
const FRESH = "2026-12-17T00:00:00Z";
const OLD = "2026-11-01T00:00:00Z";
const url = "https://apps.apple.com/us/app/x/id1";

/** Fixed fixture: two apps, two plans for one of them, four regions, one of each situation. */
function fixture(): Snapshot {
  const ok = (app: string, plan: string, region: string, at = FRESH) => ({
    app,
    plan,
    region,
    status: "ok" as const,
    source_url: url,
    price: 10,
    currency: "USD",
    display_price: "$10",
    cny: 70,
    usd: 10,
    observed_at: at,
    attempted_at: at,
  });
  return {
    schema_version: 2,
    collected_at: FRESH,
    source: "App Store",
    fx: { source: "fx", updated_at: "today", rates: { USD: 1, CNY: 7 } },
    apps: [
      { id: "chatgpt", name: "ChatGPT", provider: "OpenAI", app_store_id: "1" },
      { id: "claude", name: "Claude", provider: "Anthropic", app_store_id: "2" },
    ],
    plans: [
      { app: "chatgpt", id: "plus-month", label: "Plus", period: "month" },
      { app: "chatgpt", id: "pro-month", label: "Pro", period: "month" },
      { app: "claude", id: "pro-month", label: "Pro", period: "month" },
    ],
    regions: [
      { code: "us", name: "美国", currency: "USD" },
      { code: "tr", name: "土耳其", currency: "TRY" },
      { code: "jp", name: "日本", currency: "JPY" },
      { code: "cn", name: "中国大陆", currency: "CNY" },
    ],
    prices: [
      ok("chatgpt", "plus-month", "us"),
      { app: "chatgpt", plan: "pro-month", region: "us", status: "missing", source_url: url, observed_at: FRESH, attempted_at: FRESH },
      // Failed this run: the old price is kept, marked stale, with its original time.
      { ...ok("chatgpt", "plus-month", "tr", OLD), stale: true, attempted_at: FRESH, error: "HTTP Error 429: Too Many Requests" } as never,
      { ...ok("chatgpt", "pro-month", "tr", OLD), stale: true, attempted_at: FRESH } as never,
      // Old but not failed this run: stale.
      ok("chatgpt", "plus-month", "jp", OLD),
      ok("chatgpt", "pro-month", "jp"),
      {
        app: "claude",
        plan: "pro-month",
        region: "us",
        status: "review",
        source_url: url,
        observed_at: FRESH,
        candidates: [{ display_price: "$20" }, { display_price: "$25" }],
      } as never,
      ok("claude", "pro-month", "jp"),
    ],
    failures: [
      { app: "chatgpt", region: "tr", attempted_at: FRESH, error: "HTTP Error 429: Too Many Requests" },
      { app: "claude", region: "tr", attempted_at: FRESH, error: "<urlopen error timed out>" },
    ],
    unavailable: [
      { app: "chatgpt", region: "cn", checked_at: FRESH },
      { app: "claude", region: "cn", checked_at: FRESH },
    ],
  };
}

test("every plan × region slot is counted once, with the same reasons as the rankings", () => {
  const res = healthResponse(fixture(), NOW);
  assert.equal(res.total, 12);
  assert.deepEqual(res.counts, { ok: 3, unavailable: 3, missing: 1, review: 1, stale: 1, failed: 3, unchecked: 0 });
  const sum = Object.values(res.counts).reduce((a, b) => a + b, 0);
  assert.equal(sum, res.total);
  assert.deepEqual(
    res.apps.map((a) => [a.app.id, a.counts.ok, a.total, a.checked_at, a.oldest_observed_at]),
    [
      ["chatgpt", 2, 8, FRESH, FRESH],
      ["claude", 1, 4, FRESH, FRESH],
    ],
  );
  assert.equal(issueCount(res.counts), 6);
  assert.deepEqual(
    res.regions.map((r) => [r.code, issueCount(r.counts), r.total]),
    [
      ["us", 2, 3],
      ["tr", 3, 3],
      ["jp", 1, 3],
      ["cn", 0, 3],
    ],
  );
});

test("issues list the reason, the plans and the original times; failures first, no guessed prices", () => {
  const res = healthResponse(fixture(), NOW);
  assert.deepEqual(
    res.issues.map((i) => [i.kind, i.app.id, i.region.code, i.plans.map((p) => p.id)]),
    [
      ["failed", "chatgpt", "tr", ["plus-month", "pro-month"]],
      ["failed", "claude", "tr", ["pro-month"]],
      ["stale", "chatgpt", "jp", ["plus-month"]],
      ["review", "claude", "us", ["pro-month"]],
      ["missing", "chatgpt", "us", ["pro-month"]],
    ],
  );
  const [gptTr, claudeTr, stale, review] = res.issues;
  assert.equal(gptTr.reason, "App Store 限制访问频率（HTTP 429）；保留上次价格，不参与排行");
  assert.equal(gptTr.observed_at, OLD);
  assert.equal(gptTr.attempted_at, FRESH);
  assert.equal(claudeTr.reason, "App Store 页面超时");
  assert.equal(claudeTr.observed_at, null);
  assert.equal(stale.reason, "超过 7 天没有取得新价格");
  assert.equal(stale.observed_at, OLD);
  assert.deepEqual(review.candidates, ["$20", "$25"]);
  assert.doesNotMatch(JSON.stringify(res.issues), /cny|usd/);
  assert.match(healthMeta(res).description, /3 个可比价格，6 个缺价/);
});

test("collector errors become short public reasons", () => {
  assert.equal(failureReason("HTTP Error 403: Forbidden"), "App Store 返回 HTTP 403");
  assert.equal(failureReason("timeout"), "App Store 页面超时");
  assert.equal(failureReason("[Errno 54] Connection reset by peer"), "网络连接失败");
  assert.equal(failureReason("App Store 返回了其他地区或页面"), "App Store 返回了其他地区或页面");
  assert.equal(failureReason("页面没有应用内购买列表"), "页面没有可读取的应用内购买列表");
  assert.equal(failureReason(undefined), "页面读取失败");
  assert.equal(failureReason("something odd"), "页面读取失败");
});

const asset =
  '<!doctype html><html><head><title>default</title><meta name="description" content="default"></head><body><div id="root"></div></body></html>';
let mf: Miniflare;
const TOKEN = "t".repeat(32);
const ORIGIN = "https://example.test";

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
});
after(() => mf?.dispose());

test("the data health API and server-rendered page describe the stored snapshot", async () => {
  const api = await mf.dispatchFetch(`${ORIGIN}/api/data-health`);
  assert.equal(api.status, 200);
  const res = (await api.json()) as DataHealthResponse;
  assert.ok(res.total > 0);
  assert.equal(Object.values(res.counts).reduce((a, b) => a + b, 0), res.total);
  assert.equal((await mf.dispatchFetch(`${ORIGIN}/api/data-health`, { method: "POST" })).status, 405);

  const page = await mf.dispatchFetch(`${ORIGIN}/data-health`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>数据健康 · 缺价、待核对与采集失败/);
  assert.match(html, /<h1>数据健康<\/h1>/);
  assert.match(html, /最近一次采集：<time datetime="/);
  assert.match(html, /<h2>各 App 采集状态<\/h2>/);
  assert.match(html, /<a href="\/apps\/chatgpt">ChatGPT<\/a>/);
  assert.match(html, /<h2>缺价、待核对与采集失败明细<\/h2>/);
  assert.match(html, /<meta name="robots" content="index, follow">/);
  const initial = JSON.parse(/<script type="application\/json" id="initial-data">(.*?)<\/script>/s.exec(html)![1]);
  assert.deepEqual(Object.keys(initial), ["/api/data-health"]);
  assert.equal(initial["/api/data-health"].total, res.total);
  assert.match(await (await mf.dispatchFetch(`${ORIGIN}/about`)).text(), /<a href="\/data-health">数据健康<\/a>/);
  assert.equal((await mf.dispatchFetch(`${ORIGIN}/data-health/x`)).status, 404);
});

test("each app says when its first price leaves the rankings", () => {
  const data = structuredClone(bundled) as unknown as Snapshot;
  const at = Date.parse(data.collected_at);
  for (const p of data.prices) p.observed_at = data.collected_at;
  const early = data.prices.find((p) => p.app === "claude" && p.status === "ok")!;
  early.observed_at = new Date(at - 2 * 86_400_000).toISOString();
  const find = (now: number, id: string) => healthResponse(data, now).apps.find((a) => a.app.id === id)!.expires_at;
  assert.equal(find(at, "claude"), new Date(at + 5 * 86_400_000).toISOString());
  assert.equal(find(at, "gemini"), new Date(at + 7 * 86_400_000).toISOString());
  assert.equal(find(at + 8 * 86_400_000, "gemini"), null);
});
