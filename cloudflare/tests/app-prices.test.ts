import assert from "node:assert/strict";
import test from "node:test";
import {
  appDetail,
  appsResponse,
  planBoard,
  regionDetail,
  regionsByPrice,
  regionsResponse,
  storeUrl,
  validSnapshot,
  type Snapshot,
  type SnapshotPrice,
} from "../shared/app-prices";
import bundled from "../shared/official-prices.json";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const AT = "2026-12-12T08:00:00+00:00";
const OLD = "2026-12-01T08:00:00+00:00";

const price = (region: string, cny: number, changes: Partial<SnapshotPrice> = {}): SnapshotPrice => ({
  app: "chatgpt",
  plan: "plus-month",
  region,
  status: "ok",
  source_url: `https://apps.apple.com/${region}/app/chatgpt/id6448311069`,
  price: cny,
  currency: "CNY",
  display_price: `P ${cny}`,
  cny,
  usd: cny / 7,
  observed_at: AT,
  channel: "ios",
  ...changes,
});

function fixture(): Snapshot {
  return {
    schema_version: 2,
    collected_at: AT,
    source: "App Store",
    fx: { source: "fx.test", updated_at: "Sat, 12 Dec 2026", rates: { USD: 1, CNY: 7 } },
    apps: [
      { id: "chatgpt", name: "ChatGPT", provider: "OpenAI", app_store_id: "6448311069", slug: "chatgpt", featured: "plus-month" },
      { id: "claude", name: "Claude", provider: "Anthropic", app_store_id: "6473753684", slug: "claude-by-anthropic", featured: "pro-month" },
    ],
    plans: [
      { app: "chatgpt", id: "go-month", label: "ChatGPT Go", period: "month" },
      { app: "chatgpt", id: "plus-month", label: "ChatGPT Plus", period: "month" },
      { app: "claude", id: "pro-month", label: "Claude Pro", period: "month" },
    ],
    regions: [
      { code: "us", name: "美国", currency: "USD", area: "americas" },
      { code: "ph", name: "菲律宾", currency: "PHP", area: "asia" },
      { code: "jp", name: "日本", currency: "JPY", area: "asia" },
      { code: "tr", name: "土耳其", currency: "TRY", area: "europe" },
      { code: "gb", name: "英国", currency: "GBP", area: "europe" },
      { code: "cn", name: "中国大陆", currency: "CNY", area: "asia" },
      { code: "br", name: "巴西", currency: "BRL", area: "americas" },
      { code: "eg", name: "埃及", currency: "EGP", area: "africa" },
    ],
    prices: [
      price("us", 140),
      price("ph", 104),
      price("jp", 104),
      price("tr", 50, { stale: true }),
      price("gb", 173),
      price("br", 116, { observed_at: OLD }),
      price("eg", 0, { status: "missing", price: undefined, cny: undefined, usd: undefined }),
      price("us", 1, { channel: "web" }),
      price("us", 140, { app: "claude", plan: "pro-month" }),
    ],
    failures: [{ app: "claude", region: "ph", error: "timeout" }],
    unavailable: [{ app: "chatgpt", region: "cn", checked_at: AT }],
  };
}

const chatgpt = (data: Snapshot) => data.apps[0];
const plus = (data: Snapshot) => data.plans[1];

test("a plan board ranks comparable prices by CNY and keeps equal prices in region order", () => {
  const data = fixture();
  const board = planBoard(data, chatgpt(data), plus(data), NOW);
  assert.deepEqual(board.prices.map((p) => [p.rank, p.code, p.mark]), [
    [1, "ph", "lowest"],
    [2, "jp", null],
    [3, "us", null],
    [4, "gb", "highest"],
  ]);
  assert.equal(board.lowest?.code, "ph");
  assert.equal(board.highest?.code, "gb");
  assert.equal(board.save_vs_highest, 40); // 1 - 104/173
  assert.equal(board.save_vs_us, 26); // 1 - 104/140
  assert.deepEqual(board.prices.map((p) => p.vs_us), [-26, -26, 0, 24]);
  assert.equal(board.prices[0].area, "asia");
});

test("regions that cannot be compared are listed with the reason, never estimated", () => {
  const data = fixture();
  const board = planBoard(data, chatgpt(data), plus(data), NOW);
  assert.deepEqual(
    board.excluded.map((e) => [e.code, e.reason, e.observed_at]),
    [
      ["tr", "stale", AT],
      ["cn", "unavailable", null],
      ["br", "stale", OLD],
      ["eg", "missing", null],
    ],
  );
  // The former web channel's US row is ignored, not used as the US reference.
  assert.equal(board.us?.cny, 140);
});

test("a yearly plan compares with twelve months of its monthly plan in the same region and currency only", () => {
  const data = fixture();
  data.plans.push({ app: "chatgpt", id: "plus-year", label: "ChatGPT Plus 年付", period: "year" });
  const yearly = (region: string, local: number, changes: Partial<SnapshotPrice> = {}) =>
    price(region, local, { plan: "plus-year", ...changes });
  data.prices.push(
    yearly("us", 1400), // monthly 140 → 1680 a year: saves 17%
    yearly("ph", 1248), // exactly twelve months: saves 0%
    yearly("gb", 1500, { currency: "GBP" }), // currency differs from the monthly row: not compared
    yearly("br", 1000), // monthly row is stale: not compared
  );
  const board = planBoard(data, chatgpt(data), data.plans[3], NOW);
  assert.deepEqual(board.monthly, { id: "plus-month", label: "ChatGPT Plus", period: "month" });
  assert.deepEqual(
    board.prices.map((p) => [p.code, p.vs_monthly]),
    [["br", null], ["ph", 0], ["us", 17], ["gb", null]],
  );
  const monthly = planBoard(data, chatgpt(data), plus(data), NOW);
  assert.equal(monthly.monthly, null);
  assert.ok(monthly.prices.every((p) => p.vs_monthly === null));
});

test("future observations and missing numbers are not comparable", () => {
  const data = fixture();
  data.prices = [price("us", 140, { observed_at: "2026-12-13T00:00:00Z" }), price("ph", 104, { cny: undefined })];
  const board = planBoard(data, chatgpt(data), plus(data), NOW);
  assert.deepEqual(board.prices, []);
  assert.equal(board.lowest, null);
  assert.equal(board.save_vs_us, null);
});

test("a single comparable region has no lowest/highest mark or savings", () => {
  const data = fixture();
  data.prices = [price("ph", 104)];
  const board = planBoard(data, chatgpt(data), plus(data), NOW);
  assert.equal(board.prices[0].mark, null);
  assert.equal(board.highest, null);
  assert.equal(board.save_vs_highest, null);
  assert.equal(board.prices[0].vs_us, null);
});

test("the app list summarises each app's featured plan and every plan's lowest price", () => {
  const list = appsResponse(fixture(), NOW);
  assert.equal(list.regions, 8);
  assert.equal(list.stale_days, 7);
  const [gpt, claude] = list.apps;
  assert.equal(gpt.featured?.plan.id, "plus-month");
  assert.equal(gpt.featured?.lowest?.code, "ph");
  assert.deepEqual(gpt.plans.map((p) => [p.id, p.regions, p.lowest?.code ?? null]), [
    ["go-month", 0, null],
    ["plus-month", 4, "ph"],
  ]);
  assert.deepEqual(gpt.unavailable.map((r) => r.code), ["cn"]);
  assert.equal(gpt.store_url, "https://apps.apple.com/us/app/chatgpt/id6448311069");
  assert.equal(claude.featured?.prices.length, 1);
});

test("app detail returns every plan, failures and unknown apps as null", () => {
  const data = fixture();
  const detail = appDetail(data, "claude", NOW)!;
  assert.equal(detail.featured, "pro-month");
  assert.deepEqual(detail.failed.map((r) => r.code), ["ph"]);
  assert.deepEqual(
    detail.plans[0].excluded.find((e) => e.code === "ph")?.reason,
    "failed",
  );
  assert.equal(appDetail(data, "cursor", NOW), null);
});

test("region views count priced plans and rank the region within each plan", () => {
  const data = fixture();
  const regions = regionsResponse(data, NOW);
  assert.deepEqual(
    regions.regions.filter((r) => ["us", "ph", "cn"].includes(r.code)).map((r) => [r.code, r.apps, r.plans]),
    [
      ["us", 2, 2],
      ["ph", 1, 1],
      ["cn", 0, 0],
    ],
  );
  const jp = regionDetail(data, "jp", NOW)!;
  const plusJp = jp.apps[0].plans.find((p) => p.plan.id === "plus-month")!;
  assert.deepEqual([plusJp.price?.rank, plusJp.total], [2, 4]);
  assert.equal(jp.apps[0].store_url, "https://apps.apple.com/jp/app/chatgpt/id6448311069");
  const cn = regionDetail(data, "cn", NOW)!;
  assert.deepEqual(cn.apps.map((a) => a.status), ["unavailable", "unchecked"]);
  assert.equal(regionDetail(fixture(), "ph", NOW)!.apps[1].status, "failed");
  assert.equal(regionDetail(data, "zz", NOW), null);
});

test("store links encode the slug and fall back to the id-only form", () => {
  assert.equal(
    storeUrl({ id: "x", name: "X", provider: "P", app_store_id: "1", slug: "a b" }, "jp"),
    "https://apps.apple.com/jp/app/a%20b/id1",
  );
  assert.equal(storeUrl({ id: "x", name: "X", provider: "P", app_store_id: "1" }), "https://apps.apple.com/us/app/id1");
});

test("push validation accepts the bundled snapshot and rejects unknown areas or markers", () => {
  assert.ok(validSnapshot(bundled));
  assert.ok(validSnapshot(fixture()));
  const unknownApp = fixture();
  unknownApp.unavailable = [{ app: "cursor", region: "us" }];
  const unknownRegion = fixture();
  unknownRegion.unavailable = [{ app: "chatgpt", region: "zz" }];
  const badArea = fixture() as unknown as { regions: { area: string }[] };
  badArea.regions[0].area = "antarctica";
  const badList = { ...fixture(), unavailable: "cn" };
  for (const value of [unknownApp, unknownRegion, badArea, badList])
    assert.equal(validSnapshot(value), false);
});

test("the bundled snapshot covers every app with a featured plan each", () => {
  const data = bundled as unknown as Snapshot;
  assert.deepEqual(data.apps.map((a) => a.id), ["chatgpt", "claude", "gemini", "grok", "perplexity", "copilot", "poe", "mistral", "characterai"]);
  for (const app of data.apps)
    assert.ok(data.plans.some((p) => p.app === app.id && p.id === app.featured), app.id);
});

test("regions carry their middle difference from the US, only when most plans can be compared", () => {
  const data = structuredClone(bundled) as unknown as Snapshot;
  const now = Date.parse(data.collected_at);
  const list = regionsResponse(data, now);
  const find = (code: string) => list.regions.find((r) => r.code === code)!;
  assert.equal(find("us").vs_us, null);
  assert.equal(find("cn").vs_us, null, "few plans are sold there");
  const gaps = data.apps
    .flatMap((app) => appDetail(data, app.id, now)!.plans)
    .flatMap((b) => b.prices.find((p) => p.code === "tr")?.vs_us ?? [])
    .sort((a, b) => a - b);
  const mid = gaps.length >> 1;
  assert.equal(find("tr").vs_us, Math.round(gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2));
  assert.equal(list.regions.reduce((n, r) => n + r.lowest, 0), data.plans.length, "each plan has one lowest region");
  const ranked = regionsByPrice(list);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].vs_us! <= ranked[i].vs_us!);
  assert.deepEqual(regionsByPrice(regionsResponse(data, now + 30 * 86_400_000)), []);
});
