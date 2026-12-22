import assert from "node:assert/strict";
import test from "node:test";
import payments from "../../config/payment-methods.json";
import store from "../../config/app-store.json";
import type { RankedPrice } from "../shared/app-prices";
import { giftCardText, lowestWithGiftCard, otherMethods, paymentMethods, paymentText, takesGiftCard } from "../shared/payment-methods";
import { GUIDE, guideRows } from "../shared/purchase-guide";

const price = (code: string, name: string, rank: number) => ({ code, name, rank, cny: rank * 100, usd: rank * 14 }) as RankedPrice;

test("every registered region, and no other, lists at least one way to pay", () => {
  assert.deepEqual(Object.keys(payments.regions).sort(), store.regions.map((r) => r.code).sort());
  for (const { code } of store.regions) assert.ok(otherMethods(paymentMethods(code)!, "zh").length, code);
});

test("gift card support follows Apple's list", () => {
  for (const code of ["us", "tr", "jp", "in"]) assert.equal(takesGiftCard(code), true, code);
  for (const code of ["ph", "ng", "eg", "pk", "ar", "kr", "sg"]) assert.equal(takesGiftCard(code), false, code);
  assert.equal(takesGiftCard("nope"), false);
  assert.equal(paymentText("nope", "x", "zh"), "");
  assert.match(paymentText("ph", "菲律宾", "zh"), /没有列出菲律宾可用的礼品卡.*GCash/);
  assert.match(paymentText("nl", "Netherlands", "en"), /iDEAL \| Wero \(to add funds only\)/);
});

test("names the cheapest gift card region when the cheapest one has none", () => {
  const prices = [price("ph", "菲律宾", 1), price("ng", "尼日利亚", 2), price("tr", "土耳其", 3), price("us", "美国", 4)];
  const board = { prices, lowest: prices[0] };
  assert.equal(lowestWithGiftCard(board)?.code, "tr");
  assert.match(giftCardText(board, "zh"), /没有列出菲律宾.*土耳其最便宜，约 ¥300\.00（第 3 名）/);
  assert.equal(giftCardText({ prices: prices.slice(2), lowest: prices[2] }, "zh"), "土耳其账户可以用当地的礼品卡付款。");
  assert.doesNotMatch(giftCardText({ prices: prices.slice(0, 2), lowest: prices[0] }, "zh"), /最便宜/);
  assert.equal(giftCardText({ prices: [], lowest: null }, "zh"), "");
  const ca = { ...price("ca", "加拿大", 2), tax: { included: false, note: "", source: "" } } as RankedPrice;
  assert.match(giftCardText({ prices: [prices[0], ca], lowest: prices[0] }, "zh"), /约 ¥200\.00（不含税，第 2 名）/);
});

test("the guide has the same sections in both languages and cites only Apple", () => {
  const shape = (lang: "zh" | "en") => GUIDE[lang].sections.map((s) => [s.text.length, s.steps?.length ?? 0, s.sources.length]);
  assert.deepEqual(shape("zh"), shape("en"));
  for (const lang of ["zh", "en"] as const)
    for (const { url } of GUIDE[lang].sections.flatMap((s) => s.sources)) assert.match(url, /^https:\/\/(support|www)\.apple\.com\//);
  const rows = guideRows("zh");
  assert.equal(rows.length, store.regions.length);
  const split = rows.findIndex((r) => !r.gift_card);
  assert.ok(split > 0 && rows.slice(split).every((r) => !r.gift_card));
});
