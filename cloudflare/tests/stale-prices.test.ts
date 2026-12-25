/** Apps whose last collection is older than the comparison limit say so instead of looking empty. */
import assert from "node:assert/strict";
import test from "node:test";
import { appDetail, appsResponse, regionDetail, staleApps, type Snapshot } from "../shared/app-prices";
import { staleNotice } from "../shared/app-store-meta";
import bundled from "../shared/official-prices.json";
import { buildPage } from "../src/seo/app-store";

const data = bundled as unknown as Snapshot;
const collected = Date.parse(data.collected_at);
const fresh = collected + 3_600_000;
const stale = collected + 8 * 86_400_000;

test("the notice names only the apps without a recent price, by their own observation day", () => {
  // Apps are collected separately: here ChatGPT was last read days before the snapshot was written.
  const mixed = structuredClone(data);
  const older = new Date(collected - 6 * 86_400_000).toISOString();
  for (const p of mixed.prices) p.observed_at = p.app === "chatgpt" ? older : data.collected_at;
  const list = appsResponse(mixed, collected + 2 * 86_400_000);
  assert.deepEqual(staleApps(list).map((a) => a.id), ["chatgpt"]);
  const day = new Date(Date.parse(older) + 8 * 3_600_000).toISOString().slice(0, 10);
  assert.ok(staleNotice(list, "/", "zh")!.includes(`ChatGPT（最后看到 ${day}）。`));
  assert.ok(staleNotice(list, "/", "en")!.includes(`ChatGPT (last observed ${older.slice(0, 10)}).`));
  assert.ok(staleNotice(list, "/apps/chatgpt/plus-month", "zh"));
  assert.equal(staleNotice(list, "/apps/claude", "zh"), null, "another app's page is not affected");
  assert.equal(staleNotice(list, "/guide", "zh"), null);
  assert.equal(staleNotice(appsResponse(mixed, collected), "/", "zh"), null);
  assert.equal(appDetail(mixed, "chatgpt", collected)!.observed_at, older, "not the snapshot's own time");
  const same = staleNotice(appsResponse(mixed, stale), "/", "zh")!;
  assert.equal(same.match(/最后看到 \d/g)!.length, 2, "apps read on one day share the date");
  assert.equal(staleApps(appsResponse(data, stale)).length, data.apps.length);
});

test("an out-of-date price is listed with its original time but never ranked", () => {
  const row = data.prices.find((p) => p.app === "chatgpt" && p.plan === "plus-month" && p.region === "ph")!;
  const board = appDetail(data, "chatgpt", stale)!.plans.find((b) => b.plan.id === "plus-month")!;
  assert.deepEqual([board.prices, board.lowest], [[], null]);
  const ph = board.excluded.find((e) => e.code === "ph")!;
  assert.deepEqual([ph.reason, ph.last_price, ph.observed_at], ["stale", row.display_price, row.observed_at]);
  const cn = board.excluded.find((e) => e.code === "cn")!;
  assert.deepEqual([cn.reason, cn.last_price], ["unavailable", null]);

  const plan = (now: number) =>
    regionDetail(data, "ph", now)!.apps.find((a) => a.app.id === "chatgpt")!.plans.find((p) => p.plan.id === "plus-month")!;
  assert.deepEqual(plan(stale).last, { display_price: row.display_price, observed_at: row.observed_at });
  assert.equal(plan(stale).price, null);
  assert.equal(plan(fresh).last, null);
});

test("the server-rendered plan page lists the last observed prices when nothing is ranked", () => {
  const html = (now: number) => buildPage(data, "/apps/chatgpt/plus-month", now, "https://example.test").content;
  assert.match(html(stale), /最后一次采集到的当地标价/);
  assert.doesNotMatch(html(stale), /<th>排名<\/th>/);
  assert.doesNotMatch(html(fresh), /最后一次采集到的当地标价/);
});

test("a page without comparable prices describes itself truthfully and offers nothing to search engines", () => {
  const page = (now: number, lang: "zh" | "en" = "zh") =>
    buildPage(data, "/apps/chatgpt/plus-month", now, "https://example.test", undefined, lang);
  assert.match(page(stale).description, /最后看到于 \d{4}-\d\d-\d\d，已经过期/);
  assert.match(page(stale, "en").description, /last observed on .* too old to rank/);
  assert.match(page(fresh).description, /最低是/);
  const types = (now: number) => page(now).jsonLd.map((x) => x["@type"]);
  assert.deepEqual(types(stale), ["BreadcrumbList"]);
  assert.deepEqual(types(fresh), ["BreadcrumbList", "SoftwareApplication"]);
});
