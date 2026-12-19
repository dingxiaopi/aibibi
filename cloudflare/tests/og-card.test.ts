import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appDetail, STALE_DAYS, type Snapshot } from "../shared/app-prices";
import { beijingTime, planName, selectedBoard } from "../shared/app-store-meta";
import { TIERS, tierResponse } from "../shared/plan-tiers";
import { drawable, localPrice, ogCard, versusUs, ogImagePath, ogPage, ogVersion, type OgCard } from "../shared/og-card";
import bundled from "../shared/official-prices.json";

const data = bundled as unknown as Snapshot;
const NOW = Date.parse(data.collected_at) + 3_600_000;
const registry = JSON.parse(readFileSync(new URL("../../config/app-store.json", import.meta.url), "utf8")) as {
  apps: { id: string; name: string }[];
  plans: { app: string; id: string; label: string }[];
  regions: { code: string; name: string }[];
};
const tiers = JSON.parse(readFileSync(new URL("../../config/plan-tiers.json", import.meta.url), "utf8")) as {
  tiers: { name: string }[];
};
const clone = () => structuredClone(data);

const PAGES = [
  ...registry.apps.map((a) => `/apps/${a.id}`),
  ...registry.plans.map((p) => `/apps/${p.app}/${p.id}`),
  ...TIERS.map((t) => `/tiers/${t.id}`),
];

/** Every string an image shows. */
const texts = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(texts) : [];

test("image addresses map to plan, app and tier pages only", () => {
  assert.equal(ogPage("/apps/chatgpt/og.png"), "/apps/chatgpt");
  assert.equal(ogPage("/apps/chatgpt/plus-month/og.png"), "/apps/chatgpt/plus-month");
  assert.equal(ogPage("/tiers/main/og.png"), "/tiers/main");
  for (const path of ["/og.png", "/regions/tr/og.png", "/tiers/og.png", "/apps/chatgpt/plus-month/x/og.png", "/apps/Chat/og.png", "/apps/chatgpt/og.jpg"])
    assert.equal(ogPage(path), null, path);
  assert.equal(ogCard(data, "/apps/nope", NOW), null);
  assert.equal(ogCard(data, "/apps/chatgpt/nope", NOW), null);
  assert.equal(ogCard(data, "/tiers/nope", NOW), null);
  assert.equal(ogCard(data, "/regions/tr", NOW), null);
});

test("a plan card shows the board's cheapest region, its own price, the US comparison and observation time", () => {
  const board = selectedBoard(appDetail(data, "chatgpt", NOW)!, "plus-month")!;
  const card = ogCard(data, "/apps/chatgpt/plus-month", NOW)!;
  assert.equal(card.kind, "plan");
  if (card.kind !== "plan") return;
  const lowest = board.lowest!;
  assert.equal(card.title, planName(board.plan));
  assert.equal(card.lowest!.region, lowest.name);
  assert.equal(card.lowest!.price, localPrice(lowest));
  assert.equal(card.lowest!.per, "/ 月");
  assert.match(card.lowest!.converted, /^约 ¥[\d,.]+ · \$[\d,.]+$/);
  assert.ok(lowest.vs_us! < 0, "the cheapest region is below the US price");
  assert.deepEqual(card.versus, { text: `比美区便宜 ${-lowest.vs_us!}%`, tone: "cheaper" });
  assert.ok(card.observed!.includes(beijingTime(lowest.observed_at)));
  assert.ok(card.us!.startsWith(`美区 ${board.us!.display_price}`));
  assert.ok(card.us!.endsWith("（不含税）"), "US list prices exclude tax");
  assert.match(card.footnote, new RegExp(`共比较 ${board.prices.length} 个地区`));
  assert.ok(card.alt.includes(lowest.name));
  // The app page shows its featured plan.
  const app = ogCard(data, "/apps/chatgpt", NOW)!;
  assert.equal(app.title, card.title);
});

test("without a comparable US price the card says so and shows no US figure", () => {
  const snap = clone();
  const us = snap.prices.find((p) => p.app === "chatgpt" && p.plan === "plus-month" && p.region === "us")!;
  us.status = "missing";
  delete us.price;
  const card = ogCard(snap, "/apps/chatgpt/plus-month", NOW)!;
  assert.equal(card.kind === "plan" && card.versus?.text, "美区暂无可比价格");
  assert.equal(card.kind === "plan" && card.us, null);
});

test("the US comparison covers cheaper, pricier, equal, the US itself and no US price", () => {
  const p = selectedBoard(appDetail(data, "chatgpt", NOW)!, "plus-month")!.prices[0];
  assert.deepEqual(versusUs({ ...p, code: "tr", vs_us: -45 }), { text: "比美区便宜 45%", tone: "cheaper" });
  assert.deepEqual(versusUs({ ...p, code: "ch", vs_us: 12 }), { text: "比美区贵 12%", tone: "pricier" });
  assert.deepEqual(versusUs({ ...p, code: "ca", vs_us: 0 }), { text: "与美区同价", tone: "neutral" });
  assert.deepEqual(versusUs({ ...p, code: "us", vs_us: 0 }), { text: "美区就是最低价", tone: "neutral" });
  assert.deepEqual(versusUs({ ...p, code: "tr", vs_us: null }), { text: "美区暂无可比价格", tone: "neutral" });
});

test("a plan without comparable prices says so instead of showing a number", () => {
  const later = Date.parse(data.collected_at) + (STALE_DAYS + 30) * 86_400_000;
  const card = ogCard(data, "/apps/chatgpt/plus-month", later)!;
  assert.equal(card.kind, "plan");
  if (card.kind !== "plan") return;
  assert.equal(card.lowest, null);
  assert.equal(card.versus, null);
  assert.equal(card.observed, null);
  assert.ok(!texts(card).some((t) => /[¥$]\d/.test(t)), "no price on an empty card");
  assert.match(card.alt, /暂无可比较/);
});

test("the version follows what the image shows: same snapshot, same address; a new price or ageing out, a new one", () => {
  const card = ogCard(data, "/apps/claude/pro-month", NOW)!;
  const version = ogVersion(card);
  assert.match(version, /^[0-9a-f]{14}$/);
  assert.equal(ogVersion(ogCard(clone(), "/apps/claude/pro-month", NOW + 60_000)!), version);
  assert.equal(ogImagePath("/apps/claude/pro-month", card), `/apps/claude/pro-month/og.png?v=${version}`);

  const pushed = clone();
  const board = selectedBoard(appDetail(data, "claude", NOW)!, "pro-month")!;
  const row = pushed.prices.find((p) => p.app === "claude" && p.plan === "pro-month" && p.region === board.lowest!.code)!;
  row.observed_at = new Date(Date.parse(row.observed_at!) + 3_600_000).toISOString();
  assert.notEqual(ogVersion(ogCard(pushed, "/apps/claude/pro-month", NOW)!), version);

  const aged = ogCard(data, "/apps/claude/pro-month", NOW + (STALE_DAYS + 30) * 86_400_000)!;
  assert.notEqual(ogVersion(aged), version);
});

test("a price symbol the fonts cannot draw is written as the currency code with the same amount", () => {
  const board = selectedBoard(appDetail(data, "chatgpt", NOW)!, "plus-month")!;
  const sample = { ...board.prices[0], currency: "THB", price: 259, display_price: "฿259.00" };
  assert.equal(drawable("฿"), false);
  assert.equal(localPrice(sample), "THB 259");
  assert.equal(localPrice({ ...sample, price: 1299.5 }), "THB 1,299.50");
  assert.equal(localPrice({ ...sample, display_price: "₺249,99" }), "₺249,99");
  // A bare dollar sign gets its currency code; US dollars and prefixed dollars stay as the App Store shows them.
  assert.equal(localPrice({ ...sample, currency: "CAD", display_price: "$129.00" }), "$129.00 CAD");
  assert.equal(localPrice({ ...sample, currency: "COP", display_price: "$\u00a024.900,00" }), "$\u00a024.900,00 COP");
  assert.equal(localPrice({ ...sample, currency: "USD", display_price: "$19.99" }), "$19.99");
  assert.equal(localPrice({ ...sample, currency: "BRL", display_price: "R$\u00a039,90" }), "R$\u00a039,90");
  assert.equal(localPrice({ ...sample, currency: "HKD", display_price: "HK$\u00a038.00" }), "HK$\u00a038.00");
});

test("a tier card lists one billing period, cheapest first, with each plan's own cheapest region", () => {
  for (const tier of TIERS) {
    const card = ogCard(data, `/tiers/${tier.id}`, NOW)!;
    assert.equal(card.kind, "tier");
    if (card.kind !== "tier") continue;
    const res = tierResponse(data, tier.id, NOW)!;
    const monthly = res.apps.flatMap((a) => a.plans.filter((b) => b.plan.period === "month"));
    assert.equal(card.rows.length + card.more, monthly.length, tier.id);
    assert.ok(card.title.startsWith(`${tier.name}档月付`));
    for (const row of card.rows) {
      const board = monthly.find((b) => b.plan.label === row.plan)!;
      assert.ok(board, row.plan);
      assert.equal(row.region, board.lowest?.name ?? null);
      if (board.lowest) assert.ok(row.price!.startsWith(localPrice(board.lowest)));
    }
    const yuan = card.rows.filter((r) => r.converted).map((r) => Number(r.converted!.replace(/[^\d.]/g, "")));
    assert.deepEqual(yuan, [...yuan].sort((a, b) => a - b), tier.id);
    const shown = card.rows.flatMap((r) => (r.region ? [monthly.find((b) => b.plan.label === r.plan)!.lowest!] : []));
    for (const p of shown.filter((p) => p.tax)) assert.ok(card.footnote.includes(`${p.name}`) && card.footnote.includes("标价不含税"));
  }
});

test("the bundled fonts draw every registered name and every text of every image", () => {
  const names = [
    ...registry.apps.map((a) => a.name),
    ...registry.plans.map((p) => p.label),
    ...registry.regions.map((r) => r.name),
    ...tiers.tiers.map((t) => t.name),
  ];
  for (const name of names) assert.ok(drawable(name), `${name}: run npm run og:fonts`);
  const cards: OgCard[] = PAGES.map((p) => ogCard(data, p, NOW)!);
  cards.push(ogCard(data, "/apps/chatgpt/plus-month", NOW + 400 * 86_400_000)!);
  const layout = readFileSync(new URL("../src/og/layout.ts", import.meta.url), "utf8");
  const fixed = [...new Set(layout)].filter((c) => c.codePointAt(0)! > 0x7e && !drawable(c));
  assert.deepEqual(fixed, [], "text in src/og/layout.ts: run npm run og:fonts");
  for (const card of cards)
    for (const text of texts(card))
      assert.ok(drawable(text), `${JSON.stringify(text)}: ${[...text].filter((c) => !drawable(c)).join("")}`);
});
