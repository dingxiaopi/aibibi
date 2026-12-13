import assert from "node:assert/strict";
import test from "node:test";
import { regionTax, TAX_EXCLUDED, withTax } from "../shared/region-tax";
import { taxLine, taxRange } from "../shared/app-store-meta";
import { regionRef } from "../shared/app-prices";

test("only the US and Canada list prices without tax; every other region includes it", () => {
  assert.deepEqual(TAX_EXCLUDED, ["us", "ca"]);
  assert.equal(regionTax("tr"), null);
  assert.equal(regionRef({ code: "jp", name: "日本", currency: "JPY" }).tax, null);
  assert.equal(regionRef({ code: "ca", name: "加拿大", currency: "CAD" }).tax?.min, 0.05);
});

test("Canada gets an estimated checkout range; the US is never estimated", () => {
  const ca = regionTax("ca");
  const us = regionTax("us");
  assert.deepEqual(withTax(100, ca), [105, 115]);
  assert.equal(withTax(100, us), null);
  assert.equal(withTax(100, null), null);
  assert.equal(taxRange(ca), "5%–15%");
  assert.equal(taxRange(us), null);
  assert.equal(taxLine(140, ca, "CNY"), "不含税 · 含税约 ¥147.00–¥161.00");
  assert.equal(taxLine(20, us, "USD"), "不含税 · 结账另加销售税");
  assert.equal(taxLine(20, null, "USD"), null);
});
