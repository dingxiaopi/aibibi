import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { planBoard, type Snapshot } from "../shared/app-prices";
import bundled from "../shared/official-prices.json";
import {
  MY_REGIONS_LIMIT,
  aboveLowest,
  mineFirst,
  mineInBoard,
  parseMyRegions,
  toggleRegion,
} from "../web/lib/my-regions";

test("saved regions are parsed defensively: malformed storage never breaks a page", () => {
  assert.deepEqual(parseMyRegions(null), []);
  assert.deepEqual(parseMyRegions(""), []);
  assert.deepEqual(parseMyRegions("not json"), []);
  assert.deepEqual(parseMyRegions('{"us":true}'), []);
  assert.deepEqual(parseMyRegions('["tr","us","tr",1,"<b>","US",""]'), ["tr", "us"]);
  const many = JSON.stringify(Array.from({ length: 20 }, (_, i) => `r${i}`));
  assert.equal(parseMyRegions(many).length, MY_REGIONS_LIMIT);
});

test("toggling adds in order, removes, and stops at the limit", () => {
  assert.deepEqual(toggleRegion([], "tr"), ["tr"]);
  assert.deepEqual(toggleRegion(["tr"], "us"), ["tr", "us"]);
  assert.deepEqual(toggleRegion(["tr", "us"], "tr"), ["us"]);
  assert.deepEqual(toggleRegion([], "../x"), []);
  const full = Array.from({ length: MY_REGIONS_LIMIT }, (_, i) => `r${i}`);
  assert.deepEqual(toggleRegion(full, "us"), full);
  assert.deepEqual(toggleRegion(full, "r0"), full.slice(1));
});

test("mineFirst moves saved regions to the front and keeps both groups in their order", () => {
  const items = ["us", "tr", "jp", "ng", "in"].map((code) => ({ code }));
  assert.deepEqual(
    mineFirst(items, ["in", "tr"]).map((i) => i.code),
    ["tr", "in", "us", "jp", "ng"],
  );
  assert.deepEqual(
    mineFirst(items, []).map((i) => i.code),
    ["us", "tr", "jp", "ng", "in"],
  );
});

const NOW = Date.parse("2026-11-10T00:00:00Z");
function snapshot(): Snapshot {
  const base = structuredClone(bundled) as unknown as Snapshot;
  const at = "2026-11-09T00:00:00Z";
  const region = (code: string, name: string, currency: string) => ({ code, name, currency });
  return {
    ...base,
    collected_at: at,
    fx: { source: "test", updated_at: "2026-11-09", rates: { USD: 7, TRY: 0.2, JPY: 0.05, CAD: 5 } },
    apps: [{ id: "a", name: "A", provider: "P", app_store_id: "1" }],
    plans: [{ app: "a", id: "pro-month", label: "Pro", period: "month" }],
    regions: [
      region("us", "美国", "USD"),
      region("tr", "土耳其", "TRY"),
      region("jp", "日本", "JPY"),
      region("ca", "加拿大", "CAD"),
    ],
    prices: [
      {
        app: "a",
        plan: "pro-month",
        region: "us",
        status: "ok",
        source_url: "u",
        price: 20,
        currency: "USD",
        display_price: "$20",
        cny: 140,
        usd: 20,
        observed_at: at,
      },
      {
        app: "a",
        plan: "pro-month",
        region: "tr",
        status: "ok",
        source_url: "u",
        price: 400,
        currency: "TRY",
        display_price: "₺400",
        cny: 80,
        usd: 11.4,
        observed_at: at,
      },
      {
        app: "a",
        plan: "pro-month",
        region: "jp",
        status: "ok",
        source_url: "u",
        price: 3000,
        currency: "JPY",
        display_price: "¥3000",
        cny: 150,
        usd: 21.4,
        observed_at: at,
      },
      { app: "a", plan: "pro-month", region: "ca", status: "review", source_url: "u", observed_at: at },
    ],
    failures: [],
    unavailable: [],
  };
}

test("the cheapest of my regions comes only from comparable prices; others keep their reason", () => {
  const data = snapshot();
  const board = planBoard(data, data.apps[0], data.plans[0], NOW);
  const mine = mineInBoard(board, ["jp", "ca", "us", "zz"]);
  assert.equal(mine.cheapest?.code, "us");
  assert.deepEqual(
    mine.priced.map((p) => p.code),
    ["us", "jp"],
  );
  assert.deepEqual(
    mine.missing.map((e) => [e.code, e.reason]),
    [["ca", "review"]],
  );
  assert.deepEqual(mine.unknown, ["zz"]);
  // The global lowest is Turkey; the US costs 75% more in converted CNY.
  assert.equal(board.lowest?.code, "tr");
  assert.equal(aboveLowest(mine.cheapest!, board.lowest), 75);
  assert.equal(aboveLowest(board.lowest!, board.lowest), 0);
  assert.equal(mineInBoard(board, ["ca"]).cheapest, null);
  assert.equal(mineInBoard(board, []).cheapest, null);
});

test("saved regions stay in the browser: the Worker and server-rendered pages never read them", () => {
  const dir = new URL("../src/", import.meta.url);
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  for (const file of files) {
    const source = readFileSync(new URL(file, dir), "utf8");
    assert.ok(!source.includes("my-regions"), `${file} must not depend on my regions`);
  }
});
