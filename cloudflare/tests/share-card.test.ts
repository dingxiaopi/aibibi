import assert from "node:assert/strict";
import test from "node:test";
import type { PlanBoard, RankedPrice } from "../shared/app-prices";
import { regionTax } from "../shared/region-tax";
import { shareCard, shareStyles, weeklyCard } from "../shared/share-card";
import type { FeedChange } from "../shared/price-history";

const price = (code: string, name: string, cny: number, display: string): RankedPrice => ({
  code, name, currency: "X", area: null, tax: regionTax(code), rank: 1, price: cny, display_price: display, cny,
  usd: cny / 7, vs_us: null, observed_at: "2026-12-12T01:30:00Z", source_url: "https://apps.apple.com/", mark: null,
  vs_monthly: null,
});
const tr = price("tr", "土耳其", 70, "₺ 349,99");
const ng = price("ng", "尼日利亚", 72, "₦ 14,900");
const in_ = price("in", "印度", 96, "₹ 1,950");
const br = price("br", "巴西", 104, "R$ 99,90");
const cn = price("cn", "中国", 140, "¥140");
const us = price("us", "美国", 142, "$19.99");
const ch = price("ch", "瑞士", 175, "CHF 22.00");
const board = (changes: Partial<PlanBoard> = {}): PlanBoard => ({
  plan: { id: "pro-month", label: "Claude Pro", period: "month" },
  prices: [tr, ng, in_, br, cn, us, ch], lowest: tr, us, highest: ch,
  save_vs_highest: 60, save_vs_us: 51, excluded: [], monthly: null,
  ...changes,
});
const input = { currency: "CNY" as const, fxSource: "示例汇率" };

test("a plan without a compared price offers no card", () => {
  const empty = board({ prices: [], lowest: null, highest: null, us: null });
  assert.deepEqual(shareStyles(empty, cn), []);
  assert.equal(shareCard("lowest", { board: empty, base: cn, ...input }), null);
});

test("the lowest-price card compares against the visitor's region and keeps the observation time", () => {
  const card = shareCard("lowest", { board: board(), base: cn, ...input })!;
  assert.equal(card.headline, "土耳其");
  assert.equal(card.figure, "-50%");
  assert.equal(card.figureNote, "¥70.00 / 月 · 对比中国 ¥140.00");
  // Cheapest four, the visitor's region and the most expensive, in price order.
  assert.deepEqual(card.bars.map((b) => b.name), ["土耳其", "尼日利亚", "印度", "巴西", "中国", "瑞士"]);
  assert.equal(card.bars[0].tone, "lowest");
  assert.equal(card.bars[4].tone, "base");
  assert.equal(card.bars[5].ratio, 1);
  assert.match(card.notes[0], /土耳其采集于 2026-12-12 09:30 \(UTC\+8\)/);
  assert.doesNotMatch(card.notes[1], /不含税/);
});

test("tax-exclusive regions on the card are labelled", () => {
  const card = shareCard("lowest", { board: board(), base: us, ...input })!;
  assert.match(card.notes[1], /美国标价不含税/);
});

test("without a pricier base region the card shows the lowest price itself and no two-region card", () => {
  for (const base of [undefined, tr]) {
    assert.deepEqual(shareStyles(board(), base), ["lowest"]);
    assert.equal(shareCard("compare", { board: board(), base, ...input }), null);
    const card = shareCard("lowest", { board: board(), base, ...input })!;
    assert.equal(card.figure, "¥70.00");
    assert.equal(card.figureNote, "₺ 349,99 / 月 · 共比较 7 个地区");
  }
});

test("the two-region card states monthly and yearly savings from the compared prices", () => {
  const card = shareCard("compare", { board: board(), base: br, ...input })!;
  assert.equal(card.headline, "巴西 vs 土耳其");
  assert.equal(card.figure, "-33%");
  assert.equal(card.saving, "每月省 ¥34.00，一年省 ¥408.00");
  assert.deepEqual(card.pair.map((p) => [p.name, p.amount, p.local, p.cheaper]), [
    ["巴西", "¥104.00", "R$ 99,90 / 月", false],
    ["土耳其", "¥70.00", "₺ 349,99 / 月", true],
  ]);
  const yearly = board({ plan: { id: "pro-year", label: "Claude Pro 年付", period: "year" } });
  assert.equal(shareCard("compare", { board: yearly, base: br, ...input })!.saving, "一年省 ¥34.00");
  assert.equal(shareCard("compare", { board: board(), base: br, currency: "USD", fxSource: "x" })!.saving, "每月省 $4.86，一年省 $58.29");
});

const change = (at: string, pct: number, region = "土耳其", label = "Claude Pro"): FeedChange => ({
  code: "tr", name: region, currency: "TRY", area: null, tax: null, at, pct,
  from: { at: "2026-12-01T00:00:00Z", price: 100, display_price: "₺ 100" },
  to: { at, price: 100 + pct, display_price: `₺ ${100 + pct}` },
  app: { id: "claude", name: "Claude" }, plan: { id: "pro-month", label, period: "month" }, cny: 10, usd: 1,
});

test("the weekly card lists the last seven days' changes, largest first, and is not offered for a quiet week", () => {
  const now = Date.parse("2026-12-12T04:00:00Z");
  const changes = [
    change("2026-12-12T01:00:00Z", -21, "巴基斯坦", "ChatGPT Go"),
    change("2026-12-10T01:00:00Z", 17),
    change("2026-12-09T01:00:00Z", -3, "印度"),
    change("2026-12-05T03:59:00Z", -50, "太旧"),
  ];
  const card = weeklyCard(changes, now)!;
  assert.equal(card.kicker, "12 月 5 日 – 12 月 12 日");
  assert.equal(card.headline, "3 次价格变动");
  assert.equal(card.summary, "降价 2 次 · 涨价 1 次");
  assert.deepEqual(card.rows.map((r) => [r.plan, r.region, r.change, r.tone]), [
    ["ChatGPT Go 月付", "巴基斯坦", "↓ 21%", "down"],
    ["Claude Pro 月付", "土耳其", "↑ 17%", "up"],
    ["Claude Pro 月付", "印度", "↓ 3%", "down"],
  ]);
  assert.equal(card.more, 0);
  assert.equal(weeklyCard([changes[3]], now), null);
  assert.equal(weeklyCard([], now), null);
  const many = Array.from({ length: 9 }, (_, i) => change("2026-12-11T00:00:00Z", -(i + 1)));
  const busy = weeklyCard(many, now)!;
  assert.equal(busy.rows.length, 6);
  assert.equal(busy.rows[0].change, "↓ 9%");
  assert.equal(busy.more, 3);
  assert.equal(busy.summary, "降价 9 次");
});
