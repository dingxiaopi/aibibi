import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { appDetail, planBoard, type Snapshot } from "../shared/app-prices";
import { MAP_COLS, MAP_ROWS, MAP_TILES } from "../shared/map-tiles";
import { MAP_BANDS, bandOf, mapCells, mapMeta, mapPath, vsUsText } from "../shared/price-map";
import { mapPage } from "../src/seo/price-map";

const NOW = Date.parse("2026-12-18T00:00:00Z");
const FRESH = "2026-12-17T00:00:00Z";
const OLD = "2026-11-01T00:00:00Z";
const url = "https://apps.apple.com/us/app/x/id1";

const ok = (app: string, plan: string, region: string, price: number, currency: string, cny: number, at = FRESH) => ({
  app,
  plan,
  region,
  status: "ok" as const,
  source_url: url.replace("/us/", `/${region}/`),
  price,
  currency,
  display_price: `${price} ${currency}`,
  cny,
  usd: Math.round((cny / 7) * 100) / 100,
  observed_at: at,
  attempted_at: at,
});

/** Fixed fixture: one region in each situation the map distinguishes. */
function fixture(): Snapshot {
  return {
    schema_version: 2,
    collected_at: FRESH,
    source: "App Store",
    fx: { source: "fx", updated_at: "today", rates: { USD: 1, CNY: 7 } },
    apps: [
      { id: "chatgpt", name: "ChatGPT", provider: "OpenAI", app_store_id: "1", featured: "plus-month" },
      { id: "claude", name: "Claude", provider: "Anthropic", app_store_id: "2" },
    ],
    plans: [
      { app: "chatgpt", id: "plus-month", label: "Plus", period: "month" },
      { app: "claude", id: "pro-month", label: "Pro", period: "month" },
    ],
    regions: [
      { code: "us", name: "美国", currency: "USD" },
      { code: "tr", name: "土耳其", currency: "TRY" },
      { code: "jp", name: "日本", currency: "JPY" },
      { code: "gb", name: "英国", currency: "GBP" },
      { code: "cn", name: "中国大陆", currency: "CNY" },
      { code: "in", name: "印度", currency: "INR" },
      { code: "de", name: "德国", currency: "EUR" },
    ],
    prices: [
      ok("chatgpt", "plus-month", "us", 20, "USD", 140),
      ok("chatgpt", "plus-month", "tr", 400, "TRY", 70),
      ok("chatgpt", "plus-month", "jp", 3000, "JPY", 142),
      ok("chatgpt", "plus-month", "gb", 23, "GBP", 196),
      // Observed too long ago: kept with its time, never coloured.
      ok("chatgpt", "plus-month", "de", 22, "EUR", 160, OLD),
      { app: "chatgpt", plan: "plus-month", region: "in", status: "missing", source_url: url, observed_at: FRESH },
      // No US price for Claude: nothing can be compared against the US.
      ok("claude", "pro-month", "jp", 3000, "JPY", 142),
      { app: "claude", plan: "pro-month", region: "us", status: "review", source_url: url, observed_at: FRESH },
    ],
    failures: [],
    unavailable: [
      { app: "chatgpt", region: "cn", checked_at: FRESH },
      { app: "claude", region: "cn", checked_at: FRESH },
    ],
  };
}
const board = (data: Snapshot, app: string, plan: string) =>
  planBoard(
    data,
    data.apps.find((a) => a.id === app)!,
    data.plans.find((p) => p.app === app && p.id === plan)!,
    NOW,
  );

test("bands follow the percent difference from the US, cheapest first, with a ±5% neutral band", () => {
  assert.deepEqual([-80, -50, -49, -25, -24, -5, -4, 0, 4, 5, 24, 25, 300].map(bandOf), [
    "b0",
    "b0",
    "b1",
    "b1",
    "b2",
    "b2",
    "b3",
    "b3",
    "b3",
    "b4",
    "b4",
    "b5",
    "b5",
  ]);
  assert.equal(new Set(MAP_BANDS.map((b) => b.id)).size, MAP_BANDS.length);
});

test("only comparable prices are coloured; not offered and missing prices keep their own kind and reason", () => {
  const cells = new Map(mapCells(board(fixture(), "chatgpt", "plus-month")).map((c) => [c.code, c]));
  assert.equal(cells.size, 7);
  const kinds = Object.fromEntries(
    [...cells].map(([code, c]) => [code, c.kind === "priced" ? c.band : `${c.kind}:${c.excluded.reason}`]),
  );
  assert.deepEqual(kinds, {
    us: "b3",
    tr: "b0",
    jp: "b3",
    gb: "b5",
    cn: "unavailable:unavailable",
    in: "none:missing",
    de: "none:stale",
  });
  const de = cells.get("de")!;
  assert.ok(de.kind === "none" && de.excluded.observed_at === OLD);
  const tr = cells.get("tr")!;
  assert.ok(tr.kind === "priced");
  assert.equal(tr.price.observed_at, FRESH);
  assert.equal(tr.price.display_price, "400 TRY");
  assert.equal(vsUsText(tr.price), "比美区便宜 50%");
  const gb = cells.get("gb")!;
  assert.ok(gb.kind === "priced" && vsUsText(gb.price) === "比美区贵 40%");
  const us = cells.get("us")!;
  assert.ok(us.kind === "priced" && vsUsText(us.price) === "对比基准");
});

test("without a comparable US price nothing is banded and the page says so", () => {
  const data = fixture();
  const cells = mapCells(board(data, "claude", "pro-month"));
  const jp = cells.find((c) => c.code === "jp")!;
  assert.ok(jp.kind === "priced" && jp.band === null && vsUsText(jp.price) === "美区暂无可比价格");
  assert.match(mapMeta(appDetail(data, "claude", NOW)!)!.description, /美区暂无可比价格，暂不着色/);
  const page = mapPage(data, "claude", undefined, NOW, "https://example.test")!;
  assert.match(page.content, /美区暂无可比价格，地图不按相对美区着色/);
});

test("the server page lists local prices, conversions, the US difference and original observation times", () => {
  const page = mapPage(fixture(), "chatgpt", "plus-month", NOW, "https://example.test")!;
  assert.match(page.title, /^Plus 月付 地区价格地图/);
  assert.match(page.description, /4 个地区有可比价格，其中 1 个比美区便宜，最低是土耳其（-50%）/);
  assert.match(
    page.content,
    /<th scope="row"><a href="\/regions\/tr">土耳其<\/a><\/th><td>400 TRY<\/td><td>¥70\.00<\/td><td>\$10\.00<\/td><td>比美区便宜 50%<\/td><td><time datetime="2026-12-17T00:00:00Z">/,
  );
  assert.match(page.content, /App Store 未上架：中国大陆。/);
  assert.match(page.content, /<li>印度：页面没有这个套餐<\/li>/);
  assert.match(page.content, /<li>德国：价格过期或最近采集失败<\/li>/);
  assert.doesNotMatch(page.content, /160 EUR/);
  assert.match(page.content, new RegExp(`<a href="${mapPath("claude")}">Claude</a>`));
  assert.deepEqual(Object.keys(page.initial).sort(), ["/api/apps", "/api/apps/chatgpt"]);
  assert.deepEqual(
    page.jsonLd[0].itemListElement.map((c: { item: string }) => c.item),
    ["https://example.test/", "https://example.test/map", "https://example.test/map/chatgpt/plus-month"],
  );
});

test("/map shows the first app's featured plan; unknown apps and plans are not pages", () => {
  const data = fixture();
  const index = mapPage(data, undefined, undefined, NOW, "https://example.test")!;
  assert.match(index.content, /<h1>Plus 月付 地区价格地图<\/h1>/);
  assert.match(index.title, /^AI 订阅地区价格地图/);
  assert.equal(mapPage(data, "cursor", undefined, NOW, "https://example.test"), null);
  assert.equal(mapPage(data, "chatgpt", "pro-year", NOW, "https://example.test"), null);
});

test("the tile map has exactly one tile per registered region and no two tiles share a cell", () => {
  const config = JSON.parse(readFileSync(new URL("../../config/app-store.json", import.meta.url), "utf8")) as {
    regions: { code: string }[];
  };
  const codes = config.regions.map((r) => r.code);
  assert.deepEqual(Object.keys(MAP_TILES).sort(), [...codes].sort());
  const cells = new Map<string, string>();
  for (const [code, t] of Object.entries(MAP_TILES)) {
    assert.ok(Number.isInteger(t.col) && t.col >= 0 && t.col < MAP_COLS, code);
    assert.ok(Number.isInteger(t.row) && t.row >= 0 && t.row < MAP_ROWS, code);
    const key = `${t.col},${t.row}`;
    assert.ok(!cells.has(key), `${code} and ${cells.get(key)} share cell ${key}`);
    cells.set(key, code);
  }
});

test("no world map geometry or Natural Earth data ships with the site", () => {
  assert.ok(!existsSync(new URL("../web/maps/world.json", import.meta.url)));
  const notices = readFileSync(new URL("../../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8");
  assert.doesNotMatch(notices, /Natural Earth/);
});
