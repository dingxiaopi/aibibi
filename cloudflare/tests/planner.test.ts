import assert from "node:assert/strict";
import test from "node:test";
import type { Snapshot, SnapshotPrice } from "../shared/app-prices";
import { tierResponse } from "../shared/plan-tiers";
import {
  DEFAULT_APPS,
  parsePlannerQuery,
  plannerMeta,
  plannerQuery,
  plannerExtra,
  plannerResult,
  singleRegions,
  statusText,
} from "../shared/planner";
import bundled from "../shared/official-prices.json";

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
      { app: "chatgpt", id: "plus-month", label: "ChatGPT Plus", period: "month" },
      { app: "chatgpt", id: "plus-year", label: "ChatGPT Plus 年付", period: "year" },
      { app: "chatgpt", id: "pro100-month", label: "ChatGPT Pro $100", period: "month" },
      { app: "chatgpt", id: "pro200-month", label: "ChatGPT Pro $200", period: "month" },
      { app: "claude", id: "pro-month", label: "Claude Pro", period: "month" },
      { app: "gemini", id: "pro-month", label: "Google AI Pro", period: "month" },
      { app: "perplexity", id: "pro-month", label: "Perplexity Pro", period: "month" },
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
      // Stale: observed more than seven days before NOW.
      row("chatgpt", "plus-year", "tr", 1000, { observed_at: "2026-11-01T00:00:00Z" }),
      row("chatgpt", "pro100-month", "us", 700),
      row("chatgpt", "pro200-month", "us", 1400),
      row("chatgpt", "pro200-month", "tr", 1100),
      row("claude", "pro-month", "us", 145),
      row("claude", "pro-month", "tr", 80),
      row("gemini", "pro-month", "tr", 70),
      row("gemini", "pro-month", "us", 0, { status: "missing", price: undefined, cny: undefined, usd: undefined }),
      row("perplexity", "pro-month", "us", 150),
      row("perplexity", "pro-month", "ng", 300, { stale: true }),
    ],
    failures: [{ app: "perplexity", region: "tr" }],
    unavailable: [{ app: "claude", region: "ng" }],
  };
}

const main = () => tierResponse(fixture(), "main", NOW)!;

test("the query string is read leniently and written back canonically", () => {
  const empty = parsePlannerQuery("");
  assert.deepEqual(empty, { tier: "main", period: "month", picks: DEFAULT_APPS.map((app) => ({ app, plan: null })), regions: [] });
  assert.equal(plannerQuery(empty), "");

  const state = parsePlannerQuery("?tier=top&period=year&apps=chatgpt:pro200-month,claude,claude,BAD!,gemini:x!&regions=TR,ng,zzz,tr,1");
  assert.deepEqual(state, {
    tier: "top",
    period: "year",
    picks: [
      { app: "chatgpt", plan: "pro200-month" },
      { app: "claude", plan: null },
      { app: "gemini", plan: null },
    ],
    regions: ["tr", "ng"],
  });
  assert.equal(plannerQuery(state), "?tier=top&period=year&apps=chatgpt:pro200-month,claude,gemini&regions=tr,ng");
  assert.deepEqual(parsePlannerQuery(plannerQuery(state)), state);
  // Unknown tiers and periods fall back; an empty app list stays empty.
  assert.deepEqual(parsePlannerQuery("tier=nope&period=week&apps="), { tier: "main", period: "month", picks: [], regions: [] });
  assert.equal(plannerQuery({ tier: "main", period: "month", picks: [], regions: [] }), "?apps=");
});

test("each app gets its cheapest comparable region; totals and US savings only count real prices", () => {
  const result = plannerResult(main(), parsePlannerQuery("apps=chatgpt,claude,gemini,perplexity,grok"));
  const lines = Object.fromEntries(result.lines.map((l) => [l.app.id, l]));
  assert.equal(lines.chatgpt.best!.code, "ng");
  assert.equal(lines.chatgpt.best!.observed_at, AT);
  assert.equal(lines.chatgpt.best!.source_url, "https://apps.apple.com/ng/app/id1");
  assert.deepEqual(lines.chatgpt.saving, { cny: (140 - 60) * 12, usd: Math.round(((140 - 60) / 7) * 12 * 100) / 100 });
  assert.equal(lines.claude.best!.code, "tr");
  // Gemini: only Turkey is comparable; the US price is missing, so no saving is claimed.
  assert.equal(lines.gemini.best!.code, "tr");
  assert.equal(lines.gemini.us, null);
  assert.equal(lines.gemini.saving, null);
  // Perplexity: Nigeria is stale, Turkey failed; the US is the only comparable price.
  assert.equal(lines.perplexity.best!.code, "us");
  assert.deepEqual(lines.perplexity.saving, { cny: 0, usd: 0 });
  // Grok has no main-tier plan in this snapshot.
  assert.equal(lines.grok.status, "no-plan");
  assert.equal(statusText(lines.grok, "主力", "month", 0), "Grok 没有主力档月付套餐");

  const t = result.totals;
  assert.equal(t.counted, 4);
  assert.deepEqual(t.period, { cny: 60 + 80 + 70 + 150, usd: Math.round(((60 + 80 + 70 + 150) / 7) * 100) / 100 });
  assert.equal(t.year.cny, (60 + 80 + 70 + 150) * 12);
  assert.equal(t.compared, 3);
  assert.equal(t.us_year.cny, (140 + 145 + 150) * 12);
  assert.equal(t.saving_year.cny, (80 + 65 + 0) * 12);
  assert.equal(t.saving_pct, Math.round(((80 + 65) / (140 + 145 + 150)) * 100));
});

test("only the chosen regions are searched and the regions without a price say why", () => {
  const result = plannerResult(main(), parsePlannerQuery("apps=chatgpt,claude,perplexity&regions=tr,ng,xx"));
  assert.deepEqual(result.regions, ["tr", "ng"]);
  const [chatgpt, claude, perplexity] = result.lines;
  assert.equal(chatgpt.best!.code, "ng");
  assert.equal(claude.best!.code, "tr");
  assert.deepEqual(claude.skipped.map((e) => [e.code, e.reason]), [["ng", "unavailable"]]);
  // The US is not among the chosen regions, but stays the reference for savings.
  assert.equal(perplexity.status, "no-price");
  assert.equal(perplexity.best, null);
  assert.equal(perplexity.us!.code, "us");
  assert.deepEqual(perplexity.skipped.map((e) => [e.code, e.reason]), [["tr", "failed"], ["ng", "stale"]]);
  assert.equal(statusText(perplexity, "主力", "month", 2), "你选的地区都没有可比价格");
  assert.equal(result.totals.counted, 2);
  assert.equal(result.totals.compared, 2);
  assert.equal(plannerQuery(result.state), "?apps=chatgpt,claude,perplexity&regions=tr,ng");
});

test("yearly plans use yearly prices only, never twelve monthly ones", () => {
  const result = plannerResult(main(), parsePlannerQuery("period=year&apps=chatgpt,claude"));
  const [chatgpt, claude] = result.lines;
  // Turkey's yearly price is stale, so the US yearly price is the cheapest comparable one.
  assert.equal(chatgpt.plan!.id, "plus-year");
  assert.equal(chatgpt.best!.code, "us");
  assert.deepEqual(chatgpt.year, { cny: 1400, usd: 200 });
  assert.equal(claude.status, "no-plan");
  assert.equal(result.totals.year.cny, 1400);
  assert.equal(result.totals.saving_year.cny, 0);
});

test("several plans of one app in a tier: the pick is kept, a foreign plan falls back to the first", () => {
  const top = tierResponse(fixture(), "top", NOW)!;
  const picked = plannerResult(top, parsePlannerQuery("tier=top&apps=chatgpt:pro200-month"));
  assert.deepEqual(picked.lines[0].options.map((p) => p.id), ["pro100-month", "pro200-month"]);
  assert.equal(picked.lines[0].plan!.id, "pro200-month");
  assert.equal(picked.lines[0].best!.code, "tr");
  assert.equal(plannerQuery(picked.state), "?tier=top&apps=chatgpt:pro200-month");
  const fallback = plannerResult(top, parsePlannerQuery("tier=top&apps=chatgpt:plus-month,nobody"));
  assert.equal(fallback.lines[0].plan!.id, "pro100-month");
  assert.deepEqual(fallback.state.picks, [{ app: "chatgpt", plan: null }]);
  assert.equal(plannerQuery(fallback.state), "?tier=top&apps=chatgpt");
});

test("the bundled snapshot gives every default app a price and the description names the total", () => {
  const data = bundled as unknown as Snapshot;
  const now = Date.parse(data.collected_at) + 3_600_000;
  const res = tierResponse(data, "main", now)!;
  const result = plannerResult(res, parsePlannerQuery(""));
  assert.equal(result.totals.counted, DEFAULT_APPS.length);
  for (const line of result.lines) {
    assert.ok(line.best && line.best.cny <= (line.us?.cny ?? Infinity), line.app.id);
    assert.ok(Number.isFinite(Date.parse(line.best!.observed_at)));
    assert.match(line.best!.source_url, /^https:\/\/apps\.apple\.com\//);
  }
  const meta = plannerMeta(result, res.tier.name);
  assert.match(meta.title, /省钱计算器/);
  assert.match(meta.description, /一年约 ¥/);
  assert.doesNotMatch(plannerMeta(null).description, /undefined/);
});

test("one account: only regions with a price for every counted app, cheapest total first", () => {
  const run = (query: string) => singleRegions(main(), plannerResult(main(), parsePlannerQuery(query)));
  // Nigeria is ChatGPT's cheapest region but does not offer Claude.
  assert.deepEqual(run("apps=chatgpt,claude").map((r) => [r.region.code, r.year.cny]), [
    ["tr", (90 + 80) * 12],
    ["us", (140 + 145) * 12],
  ]);
  assert.deepEqual(run("apps=chatgpt,claude&regions=us,ng").map((r) => r.region.code), ["us"], "only among the chosen regions");
  assert.deepEqual(run("apps=gemini,perplexity"), [], "no region has both");
  assert.deepEqual(run("apps=chatgpt"), [], "one app needs one region anyway");
});

test("the reader's premium applies outside the US only and names apps that stop paying off", () => {
  const result = plannerResult(main(), parsePlannerQuery("apps=chatgpt,claude,perplexity,gemini"));
  assert.deepEqual(plannerExtra(result, 0).year, result.totals.year);
  assert.deepEqual(plannerExtra(result, 0).saving, result.totals.saving_year);
  const cost = plannerExtra(result, 100);
  assert.equal(cost.year.cny, (60 * 2 + 80 * 2 + 70 * 2 + 150) * 12, "Perplexity is bought in the US");
  assert.equal(cost.saving.cny, (140 - 120 + 145 - 160) * 12, "Gemini has no US price to compare with");
  assert.deepEqual(cost.notWorth.map((a) => a.id), ["claude"]);
  assert.equal(cost.mixed.cny, (60 * 2 + 145 + 70 * 2 + 150) * 12, "Claude moves to the US");
});
