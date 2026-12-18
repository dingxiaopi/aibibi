import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Snapshot, SnapshotPrice } from "../shared/app-prices";
import { tierMeta } from "../shared/app-store-meta";
import {
  DEFAULT_TIER,
  TIERS,
  TIER_PLANS,
  hasPeriod,
  parseTiers,
  tierOf,
  tierRegion,
  tierResponse,
} from "../shared/plan-tiers";
import bundled from "../shared/official-prices.json";

const registry = JSON.parse(readFileSync(new URL("../../config/app-store.json", import.meta.url), "utf8")) as {
  apps: { id: string; featured?: string }[];
  plans: { app: string; id: string; period: string }[];
};

test("every registered plan is placed in exactly one tier and every placement is registered", () => {
  const registered = new Set(registry.plans.map((p) => `${p.app}/${p.id}`));
  const placed = TIER_PLANS.map((p) => `${p.app}/${p.plan}`);
  assert.equal(new Set(placed).size, placed.length);
  for (const key of placed) assert.ok(registered.has(key), `${key} is placed in a tier but not registered in config/app-store.json`);
  for (const key of registered)
    assert.ok(placed.includes(key), `${key} is registered but not placed in config/plan-tiers.json`);
});

test("tiers are entry, main and top with main as the default; flagship plans sit where expected", () => {
  assert.deepEqual(TIERS.map((t) => [t.id, t.name]), [
    ["entry", "入门"],
    ["main", "主力"],
    ["top", "顶配"],
  ]);
  assert.equal(DEFAULT_TIER, "main");
  for (const [app, plan] of [["chatgpt", "plus-month"], ["chatgpt", "plus-year"], ["claude", "pro-month"], ["gemini", "pro-month"], ["perplexity", "pro-month"]])
    assert.equal(tierOf(app, plan), "main", `${app}/${plan}`);
  for (const [app, plan] of [["chatgpt", "pro200-month"], ["claude", "max-month"], ["claude", "ultra-month"], ["gemini", "ultra-month"], ["perplexity", "max-month"]])
    assert.equal(tierOf(app, plan), "top", `${app}/${plan}`);
  assert.equal(tierOf("chatgpt", "go-month"), "entry");
  assert.equal(tierOf("chatgpt", "nope"), null);
  // Each app's featured plan is its main-tier plan where it has one.
  for (const app of registry.apps)
    if (TIER_PLANS.some((p) => p.app === app.id && p.tier === "main"))
      assert.equal(tierOf(app.id, app.featured!), "main", app.id);
});

test("broken tier configuration is refused with the reason", () => {
  const tiers = [{ id: "a", name: "A", summary: "a" }];
  assert.throws(() => parseTiers({ tiers: [], plans: [] }), /tiers must be a non-empty list/);
  assert.throws(() => parseTiers({ tiers: [...tiers, ...tiers], plans: [] }), /duplicate tier a/);
  assert.throws(() => parseTiers({ tiers: [{ id: "A!", name: "A", summary: "a" }], plans: [] }), /invalid tier id/);
  assert.throws(() => parseTiers({ tiers: [{ id: "a", name: "", summary: "a" }], plans: [] }), /needs a name/);
  assert.throws(
    () => parseTiers({ tiers: [{ ...tiers[0], default: true }, { id: "b", name: "B", summary: "b", default: true }], plans: [] }),
    /only one tier/,
  );
  assert.throws(() => parseTiers({ tiers, plans: [{ app: "x", plan: "y", tier: "z" }] }), /unknown tier z/);
  assert.throws(
    () => parseTiers({ tiers, plans: [{ app: "x", plan: "y", tier: "a" }, { app: "x", plan: "y", tier: "a" }] }),
    /x\/y is placed more than once/,
  );
  assert.equal(parseTiers({ tiers, plans: [] }).defaultTier, "a");
});

const NOW = Date.parse("2026-12-12T12:00:00Z");
const AT = "2026-12-12T08:00:00+00:00";
const row = (app: string, plan: string, region: string, cny: number, changes: Partial<SnapshotPrice> = {}): SnapshotPrice => ({
  app,
  plan,
  region,
  status: "ok",
  source_url: `https://apps.apple.com/${region}/app/id1`,
  price: cny,
  currency: "CNY",
  display_price: `P ${cny}`,
  cny,
  usd: cny / 7,
  observed_at: AT,
  ...changes,
});

function fixture(): Snapshot {
  return {
    schema_version: 2,
    collected_at: AT,
    source: "App Store",
    fx: { source: "fx.test", updated_at: "Sat, 12 Dec 2026", rates: { USD: 1, CNY: 7 } },
    apps: [
      { id: "chatgpt", name: "ChatGPT", provider: "OpenAI", app_store_id: "1" },
      { id: "claude", name: "Claude", provider: "Anthropic", app_store_id: "2" },
      { id: "gemini", name: "Gemini", provider: "Google", app_store_id: "3" },
      { id: "perplexity", name: "Perplexity", provider: "Perplexity AI", app_store_id: "4" },
      { id: "grok", name: "Grok", provider: "xAI", app_store_id: "5" },
    ],
    plans: [
      { app: "chatgpt", id: "go-month", label: "ChatGPT Go", period: "month" },
      { app: "chatgpt", id: "plus-month", label: "ChatGPT Plus", period: "month" },
      { app: "chatgpt", id: "plus-year", label: "ChatGPT Plus 年付", period: "year" },
      { app: "claude", id: "pro-month", label: "Claude Pro", period: "month" },
      { app: "gemini", id: "pro-month", label: "Google AI Pro", period: "month" },
      { app: "perplexity", id: "pro-month", label: "Perplexity Pro", period: "month" },
      // Grok's main-tier plan is absent from this snapshot.
      { app: "grok", id: "heavy-month", label: "SuperGrok Heavy", period: "month" },
    ],
    regions: [
      { code: "us", name: "美国", currency: "USD", area: "americas" },
      { code: "tr", name: "土耳其", currency: "TRY", area: "europe" },
      { code: "ng", name: "尼日利亚", currency: "NGN", area: "africa" },
    ],
    prices: [
      row("chatgpt", "plus-month", "us", 140),
      row("chatgpt", "plus-month", "tr", 90),
      row("chatgpt", "plus-month", "ng", 60),
      row("chatgpt", "plus-year", "us", 1400),
      row("chatgpt", "plus-year", "tr", 1000, { observed_at: "2026-11-01T00:00:00Z" }),
      row("claude", "pro-month", "us", 145),
      row("claude", "pro-month", "tr", 80),
      row("gemini", "pro-month", "us", 140),
      row("gemini", "pro-month", "tr", 0, { status: "review", price: undefined, cny: undefined, usd: undefined }),
      row("perplexity", "pro-month", "us", 150),
    ],
    failures: [{ app: "perplexity", region: "tr" }],
    unavailable: [{ app: "claude", region: "ng" }],
  };
}

test("one region side by side: priced apps cheapest first, then apps without a price, then apps without the tier", () => {
  const res = tierResponse(fixture(), "main", NOW)!;
  assert.equal(res.tier.id, "main");
  assert.deepEqual(res.apps.map((a) => [a.app.id, a.plans.map((b) => b.plan.id)]), [
    ["chatgpt", ["plus-month", "plus-year"]],
    ["claude", ["pro-month"]],
    ["gemini", ["pro-month"]],
    ["perplexity", ["pro-month"]],
    ["grok", []],
  ]);
  const tr = tierRegion(res, "month", "tr");
  assert.deepEqual(tr.map((r) => [r.app.id, r.best?.cny ?? null]), [
    ["claude", 80],
    ["chatgpt", 90],
    ["gemini", null],
    ["perplexity", null],
    ["grok", null],
  ]);
  assert.equal(tr[2].cells[0].reason, "review");
  assert.equal(tr[3].cells[0].reason, "failed");
  assert.deepEqual(tr[4].cells, []);
  // Rank is the plan's place among all comparable regions; the cheapest region is kept alongside.
  assert.equal(tr[1].cells[0].price!.rank, 2);
  assert.equal(tr[1].cells[0].total, 3);
  assert.equal(tr[1].cells[0].lowest!.code, "ng");

  const ng = tierRegion(res, "month", "ng");
  assert.equal(ng.find((r) => r.app.id === "claude")!.cells[0].reason, "unavailable");
});

test("monthly and yearly are never mixed and stale yearly prices are left out", () => {
  const res = tierResponse(fixture(), "main", NOW)!;
  assert.ok(hasPeriod(res, "year"));
  const year = tierRegion(res, "year", "tr");
  assert.deepEqual(year.map((r) => [r.app.id, r.cells.map((c) => c.plan.id)]), [
    ["chatgpt", ["plus-year"]],
    ["claude", []],
    ["gemini", []],
    ["perplexity", []],
    ["grok", []],
  ]);
  assert.equal(year[0].cells[0].price, null);
  assert.equal(year[0].cells[0].reason, "stale");
  assert.equal(year[0].best, null);
  const entry = tierResponse(fixture(), "entry", NOW)!;
  assert.equal(hasPeriod(entry, "year"), false);
  assert.equal(tierResponse(fixture(), "nope", NOW), null);
});

test("each tier page has its own title and the bundled snapshot fills every tier", () => {
  const data = bundled as unknown as Snapshot;
  const now = Date.parse(data.collected_at) + 3_600_000;
  const titles = new Set<string>();
  for (const tier of TIERS) {
    const res = tierResponse(data, tier.id, now)!;
    assert.ok(res.apps.some((a) => a.plans.some((b) => b.prices.length > 0)), tier.id);
    const meta = tierMeta(res);
    assert.ok(meta.title.startsWith(`${tier.name}档`), meta.title);
    titles.add(meta.title);
  }
  assert.equal(titles.size, TIERS.length);
  assert.match(tierMeta(tierResponse(data, "main", now)!).description, /ChatGPT Plus、Claude Pro、Google AI Pro、SuperGrok、Perplexity Pro/);
});
