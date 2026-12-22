import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import bundled from "../shared/official-prices.json";
import { regionDetail, type Snapshot } from "../shared/app-prices";
import { regionMeta, regionSummary } from "../shared/app-store-meta";
import { localize } from "../shared/names-en";
import { lastChanged } from "../src/seo/price-pages";

const data = bundled as unknown as Snapshot;
const now = Date.parse(data.collected_at);
const TOKEN = "t".repeat(32);
const KEY = "0123456789abcdef";

test("region descriptions lead with counted prices and the biggest gap to the US", () => {
  const detail = regionDetail(data, "tr", now)!;
  const cheaper = detail.apps.flatMap((a) => a.plans).filter((p) => p.price && p.price.vs_us !== null && p.price.vs_us < 0);
  const best = Math.min(...cheaper.map((p) => p.price!.vs_us!));
  const zh = regionMeta(detail).description;
  assert.ok(zh.startsWith("土耳其 App Store 有 "));
  assert.ok(zh.includes(`${cheaper.length} 个比美区便宜`) && zh.endsWith(`比美区低 ${-best}%。`), zh);
  const en = regionMeta(regionDetail(localize(data, "en"), "tr", now)!, "en").description;
  assert.ok(en.includes(`${cheaper.length} are cheaper than in the US`) && en.endsWith(`${-best}% less than the US.`), en);
  assert.match(regionSummary(regionDetail(data, "us", now)!)!, /各地区最低标价/);
  // Stale prices are never quoted.
  assert.equal(regionSummary(regionDetail(data, "tr", now + 30 * 86_400_000)!), null);
});

test("a page's change time follows its own prices", () => {
  const row = (app: string, plan: string, region: string, observed_at: string) =>
    ({ app, plan, region, observed_at, price: 1, currency: "USD", display_price: "$1" });
  const times = lastChanged(data, [
    row("chatgpt", "plus-month", "us", "2026-11-01T00:00:00Z"),
    row("claude", "pro-month", "tr", "2026-12-01T00:00:00Z"),
    row("chatgpt", "retired-month", "us", "2026-12-05T00:00:00Z"),
  ]);
  const at = (path: string) => times.has(path) ? new Date(times.get(path)!).toISOString().slice(0, 10) : null;
  assert.deepEqual(
    ["/", "/apps/chatgpt", "/apps/chatgpt/plus-month", "/regions/us", "/regions/tr", "/tiers/main", "/regions/cn", "/about"].map(at),
    ["2026-12-01", "2026-11-01", "2026-11-01", "2026-11-01", "2026-12-01", "2026-12-01", null, null],
  );
});

test("IndexNow is told only about pages with a changed price, and never blocks a push", async () => {
  const sent: { url: string; body: { host: string; key: string; keyLocation: string; urlList: string[] } }[] = [];
  let status = 200;
  const start = async (site: Record<string, unknown>) => {
    const mf = new Miniflare(convertV4MiniflareOptions({
      modules: true, script: await workerScript(site),
      compatibilityDate: "2026-10-13", compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() }, bindings: { PUBLIC_SITE: "true", COLLECTOR_INGEST_TOKEN: TOKEN },
      serviceBindings: { ASSETS: async () => new Response("missing", { status: 404 }) },
      outboundService: async (request: { url: string; json(): Promise<unknown> }) => {
        sent.push({ url: request.url, body: (await request.json()) as never });
        return new Response(null, { status });
      },
    }));
    const db = await mf.getD1Database("DB");
    for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
      await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
    return mf;
  };
  const push = async (mf: Miniflare, at: string, price?: number) => {
    const next = structuredClone(bundled) as unknown as Snapshot;
    next.collected_at = at;
    for (const p of next.prices) {
      p.observed_at = at;
      if (price && p.app === "claude" && p.plan === "pro-month" && p.region === "tr") p.price = price;
    }
    const response = await mf.dispatchFetch("https://example.test/api/collector/official", {
      method: "PUT", headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(next),
    });
    assert.equal(response.status, 200);
    await response.json();
    await new Promise((done) => setTimeout(done, 100)); // waitUntil
  };
  const on = await start({ indexNowKey: KEY });
  const off = await start({});
  try {
    assert.equal(await (await on.dispatchFetch(`https://example.test/${KEY}.txt`)).text(), KEY);
    assert.equal((await off.dispatchFetch(`https://example.test/${KEY}.txt`)).status, 404);
    await push(on, "2099-01-01T00:00:00+00:00"); // baseline
    await push(on, "2099-01-02T00:00:00+00:00"); // nothing changed
    assert.equal(sent.length, 0);
    status = 500;
    await push(on, "2099-01-03T00:00:00+00:00", 123);
    assert.equal(sent.length, 1);
    const { url, body } = sent[0];
    assert.equal(url, "https://api.indexnow.org/indexnow");
    assert.deepEqual([body.host, body.key, body.keyLocation], ["canonical.test", KEY, `https://canonical.test/${KEY}.txt`]);
    for (const path of ["/", "/en/", "/apps/claude/pro-month", "/en/apps/claude/pro-month", "/regions/tr", "/tiers/main"])
      assert.ok(body.urlList.includes(`https://canonical.test${path}`), path);
    assert.ok(!body.urlList.some((u) => u.includes("chatgpt") || u.endsWith("/regions/us")));
    await push(off, "2099-01-01T00:00:00+00:00");
    await push(off, "2099-01-02T00:00:00+00:00", 123);
    assert.equal(sent.length, 1);
  } finally {
    await on.dispose();
    await off.dispose();
  }
});
