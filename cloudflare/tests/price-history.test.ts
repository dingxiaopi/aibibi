import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import bundled from "../shared/official-prices.json";
import type { Snapshot } from "../shared/app-prices";
import {
  changeFeed,
  historyChanges,
  historyResponse,
  lastChanges,
  recentChanges,
  snapshotRows,
  trendSeries,
  type HistoryRow,
  type ChangesResponse,
  type PriceHistoryResponse,
} from "../shared/price-history";

const TOKEN = "t".repeat(32);
const DAY = 86_400_000;
const base = () => structuredClone(bundled) as unknown as Snapshot;
const priceOf = (data: Snapshot, app: string, plan: string, region: string) =>
  data.prices.find((p) => p.app === app && p.plan === plan && p.region === region)!;

/** A later snapshot in which one price changed. */
function later(data: Snapshot, at: string, change: { app: string; plan: string; region: string; price: number }) {
  const next = structuredClone(data);
  next.collected_at = at;
  for (const row of next.prices) if (row.status === "ok") row.observed_at = at;
  const row = priceOf(next, change.app, change.plan, change.region);
  row.price = change.price;
  row.display_price = `${row.currency} ${change.price}`;
  return next;
}

test("only successful current App Store reads are recorded, and only when the local price changes", () => {
  const data = base();
  const rows = snapshotRows(data);
  assert.equal(rows.length, data.prices.filter((p) => p.status === "ok" && !p.stale).length);
  assert.ok(rows.every((r) => Number.isFinite(r.price) && r.currency && r.display_price));
  assert.deepEqual(historyChanges(rows, data), [], "an unchanged snapshot adds nothing");

  const at = new Date(Date.parse(data.collected_at) + 2 * DAY).toISOString();
  const next = later(data, at, { app: "chatgpt", plan: "plus-month", region: "tr", price: 999 });
  const changed = historyChanges(rows, next);
  assert.deepEqual(changed.map((r) => [r.app, r.plan, r.region, r.price, r.observed_at]), [["chatgpt", "plus-month", "tr", 999, at]]);

  const older = later(data, "2020-01-01T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1 });
  assert.deepEqual(historyChanges(rows, older), [], "an observation older than the record is ignored");

  const failed = structuredClone(next);
  const row = priceOf(failed, "chatgpt", "plus-month", "tr");
  row.stale = true;
  assert.deepEqual(historyChanges(rows, failed), [], "a stale price keeps its old record");
  row.stale = false;
  row.status = "missing";
  assert.deepEqual(historyChanges(rows, failed), []);
});

test("history lists changes newest first with percent, marks recent changes and draws a daily trend", () => {
  const data = base();
  const tr = priceOf(data, "chatgpt", "plus-month", "tr");
  const us = priceOf(data, "chatgpt", "plus-month", "us");
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  const row = (p: typeof tr, at: number, price: number): HistoryRow => ({
    app: "chatgpt", plan: "plus-month", region: p.region, observed_at: new Date(at).toISOString(),
    price, currency: p.currency!, display_price: String(price),
  });
  const rows = [row(tr, t0, 100), row(tr, t0 + 10 * DAY, 150), row(us, t0, 20), row(us, t0 + 20 * DAY, 25)];
  const history = historyResponse(data, "chatgpt", "plus-month", rows)!;
  assert.equal(history.since, new Date(t0).toISOString());
  assert.deepEqual(history.changes.map((c) => [c.code, c.pct]), [["us", 25], ["tr", 50]]);
  assert.equal(historyResponse(data, "chatgpt", "nope", rows), null);
  assert.equal(historyResponse(data, "cursor", "plus-month", rows), null);

  const now = t0 + 45 * DAY;
  assert.deepEqual([...recentChanges(history, now).keys()], ["us"], "only changes within 30 days are marked");

  const series = trendSeries(history, "USD", now, 50);
  assert.equal(series.length, 50);
  assert.equal(series[0].lowest, null, "no region before its first record");
  const day = (iso: string) => series.find((p) => p.day === iso)!;
  assert.equal(day("2026-12-05").us, 20);
  assert.equal(day("2026-12-25").us, 25);
  const trUsd = (price: number) => Math.round(price * history.regions.find((r) => r.code === "tr")!.usd_rate * 100) / 100;
  assert.equal(day("2026-12-05").lowest, Math.min(20, trUsd(100)));
  assert.equal(day("2026-12-25").median, Math.round(((25 + trUsd(150)) / 2) * 100) / 100);
});

test("the last change groups one repricing; the trend waits for half of the regions", () => {
  const data = base();
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  const row = (region: string, at: number, price: number): HistoryRow => {
    const p = priceOf(data, "chatgpt", "plus-month", region);
    return { app: "chatgpt", plan: "plus-month", region, observed_at: new Date(at).toISOString(), price, currency: p.currency!, display_price: String(price) };
  };
  const rows = [
    row("tr", t0, 100), row("tr", t0 + 2 * DAY, 110), row("tr", t0 + 10 * DAY, 120),
    row("us", t0 + 5 * DAY, 20), row("us", t0 + 10 * DAY + 60_000, 25), row("jp", t0 + 5 * DAY, 3000),
  ];
  const history = historyResponse(data, "chatgpt", "plus-month", rows)!;
  assert.deepEqual(lastChanges(history).map((c) => c.code), ["us", "tr"]);
  assert.deepEqual(lastChanges({ changes: [] }), []);
  const series = trendSeries(history, "USD", t0 + 12 * DAY, 13);
  assert.equal(series.find((p) => p.day === "2026-12-03")!.lowest, null, "one region of three is not a trend");
  assert.equal(series.find((p) => p.day === "2026-12-06")!.us, 20);
});

test("the backfill adds the earlier Gemini prices once, and nothing to a database without history", async () => {
  const mf = await worker(ALL);
  workers.push(mf);
  const db = await mf.getD1Database("DB");
  const sql = readFileSync("backfill/2026-11-09-price-history.sql", "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " ");
  const count = async () => (await db.prepare("SELECT COUNT(*) n FROM price_history").first<{ n: number }>())!.n;
  await db.exec(sql);
  assert.equal(await count(), 0);
  await push(mf, base());
  const before = await count();
  await db.exec(sql);
  await db.exec(sql);
  assert.equal(await count(), before + 7);
  const { data } = await history(mf, "gemini/plus-month");
  assert.deepEqual(data.changes.map((c) => c.code).sort(), ["eg", "in", "ph", "tr"]);
  assert.ok(data.changes.every((c) => c.pct > 0 && c.from.at === "2026-11-09T11:08:12+00:00"));
});

async function worker(migrations: string[]) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: await workerScript(),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings: { PUBLIC_SITE: "true", COLLECTOR_INGEST_TOKEN: TOKEN },
      serviceBindings: {
        ASSETS: async () =>
          new Response('<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>', {
            headers: { "Content-Type": "text/html" },
          }),
      },
    }),
  );
  await migrate(mf, migrations);
  return mf;
}
async function migrate(mf: Miniflare, files: string[]) {
  const db = await mf.getD1Database("DB");
  for (const file of files)
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
}
const ALL = readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort();
const workers: Miniflare[] = [];
after(async () => Promise.all(workers.map((mf) => mf.dispose())));

const push = (mf: Miniflare, data: unknown) =>
  mf.dispatchFetch("https://example.test/api/collector/official", {
    method: "PUT",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
const history = async (mf: Miniflare, path = "chatgpt/plus-month") => {
  const response = await mf.dispatchFetch(`https://example.test/api/apps/${path}/history`);
  return { status: response.status, data: (await response.json()) as PriceHistoryResponse };
};

test("pushes record a baseline, then only changed prices; the API and SSR plan page show them", async () => {
  const mf = await worker(ALL);
  workers.push(mf);
  const first = base();
  const okRows = snapshotRows(first).length;
  const a = (await (await push(mf, first)).json()) as { history: number };
  assert.equal(a.history, okRows);

  const empty = await history(mf);
  assert.equal(empty.status, 200);
  assert.equal(empty.data.changes.length, 0);
  assert.ok(empty.data.since);

  const second = later(first, "2099-01-01T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1234 });
  assert.equal(((await (await push(mf, second)).json()) as { history: number }).history, 1);
  assert.equal(((await (await push(mf, second)).json()) as { changed: boolean }).changed, false);
  const third = later(second, "2099-01-02T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1234 });
  assert.equal(((await (await push(mf, third)).json()) as { history: number }).history, 0, "same price, newer time: nothing new");

  const { data } = await history(mf);
  assert.equal(data.changes.length, 1);
  assert.equal(data.changes[0].code, "tr");
  assert.equal(data.changes[0].to.price, 1234);
  assert.equal(data.changes[0].from.price, priceOf(first, "chatgpt", "plus-month", "tr").price);

  assert.equal((await history(mf, "chatgpt/nope")).status, 404);
  assert.equal((await history(mf, "cursor/plus-month")).status, 404);
  const post = await mf.dispatchFetch("https://example.test/api/apps/chatgpt/plus-month/history", { method: "POST", body: "{}" });
  assert.equal(post.status, 405);

  const html = await (await mf.dispatchFetch("https://example.test/apps/chatgpt/plus-month")).text();
  assert.match(html, /调价记录/);
  assert.match(html, /土耳其/);
  const initial = JSON.parse(html.match(/<script type="application\/json" id="initial-data">(.*?)<\/script>/s)![1]);
  assert.equal(initial["/api/apps/chatgpt/plus-month/history"].changes.length, 1);
  assert.ok(initial["/api/apps/chatgpt"]);
  const appPage = await (await mf.dispatchFetch("https://example.test/apps/chatgpt")).text();
  assert.match(appPage, /调价记录/, "the app page shows its featured plan's history");
  assert.doesNotMatch(appPage, /<!--price-history-->/);
});

test("the RSS feed lists recorded price changes newest first, never the baseline", async () => {
  const mf = await worker(ALL);
  workers.push(mf);
  const feed = async () => {
    const response = await mf.dispatchFetch("https://example.test/feed.xml");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "application/rss+xml; charset=utf-8");
    return response.text();
  };
  const first = base();
  await push(mf, first);
  const empty = await feed();
  assert.match(empty, /<rss version="2.0"/);
  assert.doesNotMatch(empty, /<item>/, "the baseline is not a change");

  const second = later(first, "2099-01-01T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1 });
  await push(mf, second);
  const third = later(second, "2099-01-02T00:00:00+00:00", { app: "claude", plan: "pro-month", region: "jp", price: 99999 });
  await push(mf, third);
  const xml = await feed();
  const items = [...xml.matchAll(/<item><title>(.*?)<\/title><link>(.*?)<\/link>/g)].map((m) => [m[1], m[2]]);
  assert.equal(items.length, 2);
  assert.match(items[0][0], /^Claude Pro 月付 · 日本涨价 \+/);
  assert.equal(items[0][1], "https://example.test/apps/claude/pro-month");
  assert.match(items[1][0], /^ChatGPT Plus 月付 · 土耳其降价 -/);
  assert.match(xml, /<pubDate>Fri, 02 Jan 2099 00:00:00 GMT<\/pubDate>/);

  const get = (query: string) => mf.dispatchFetch(`https://example.test/feed.xml${query}`, { redirect: "manual" });
  const titles = async (query: string) => [...(await (await get(query)).text()).matchAll(/<item><title>(.*?)<\/title>/g)].map((m) => m[1].split(" ")[0]);
  assert.deepEqual(await titles("?app=claude"), ["Claude"]);
  assert.deepEqual(await titles("?dir=down"), ["ChatGPT"]);
  assert.deepEqual(await titles("?app=claude&dir=down"), []);
  assert.deepEqual(await titles("?region=tr"), ["ChatGPT"]);
  assert.deepEqual(await titles("?app=claude&region=tr"), []);
  const filtered = await (await get("?app=claude&dir=up")).text();
  assert.match(filtered, /<channel><title>[^<]+ · Claude · 只看涨价<\/title>/);
  assert.ok(filtered.includes('href="https://example.test/feed.xml?app=claude&amp;dir=up" rel="self"'));
  // Unknown values and stray parameters lead to one canonical address.
  for (const [query, to] of [["?app=nobody", ""], ["?dir=down&region=jp&app=claude&x=1", "?app=claude&region=jp&dir=down"], ["?region=zz", ""]]) {
    const moved = await get(query);
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get("Location"), `https://example.test/feed.xml${to}`);
  }

  const page = await (await mf.dispatchFetch("https://example.test/")).text();
  assert.match(page, /<link rel="alternate" type="application\/rss\+xml" title="[^"]+" href="https:\/\/example.test\/feed.xml">/);
});

test("without migration 0013 the feed is empty rather than failing", async () => {
  const mf = await worker(ALL.filter((f) => !f.startsWith("0013")));
  workers.push(mf);
  const response = await mf.dispatchFetch("https://example.test/feed.xml");
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /<item>/);
});

test("without migration 0013 prices still update; after it, the stored snapshot becomes the baseline", async () => {
  const mf = await worker(ALL.filter((f) => f < "0013"));
  workers.push(mf);
  const first = base();
  const pushed = (await (await push(mf, first)).json()) as { changed: boolean; history: number };
  assert.deepEqual([pushed.changed, pushed.history], [true, 0]);
  const before = await history(mf);
  assert.equal(before.status, 200);
  assert.equal(before.data.since, null);
  assert.match(await (await mf.dispatchFetch("https://example.test/apps/chatgpt/plus-month")).text(), /还没有价格记录/);

  await migrate(mf, ALL.filter((f) => f >= "0013"));
  const second = later(first, "2099-01-01T00:00:00+00:00", { app: "claude", plan: "pro-month", region: "jp", price: 4000 });
  const result = (await (await push(mf, second)).json()) as { history: number };
  assert.equal(result.history, snapshotRows(first).length + 1, "baseline from the stored snapshot plus the change");
  const { data } = await history(mf, "claude/pro-month");
  assert.equal(data.changes.length, 1);
  assert.equal(data.changes[0].code, "jp");
  assert.equal(Date.parse(data.since!), Date.parse(snapshotRows(first).find((r) => r.app === "claude" && r.region === "jp" && r.plan === "pro-month")!.observed_at));
});

test("the change feed lists every app's changes newest first with the new price converted, never baselines", () => {
  const first = base();
  const second = later(first, "2099-01-01T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1 });
  const third = later(second, "2099-01-02T00:00:00+00:00", { app: "claude", plan: "pro-month", region: "jp", price: 99999 });
  let rows = historyChanges([], first);
  assert.deepEqual(changeFeed(first, rows).changes, [], "a baseline alone is not a change");
  assert.equal(changeFeed(first, rows).since, rows.map((r) => r.observed_at).sort()[0]);
  rows = rows.concat(historyChanges(rows, second));
  rows = rows.concat(historyChanges(rows, third));
  const feed = changeFeed(third, rows);
  assert.deepEqual(
    feed.changes.map((c) => [c.app.id, c.plan.id, c.code, c.at]),
    [
      ["claude", "pro-month", "jp", "2099-01-02T00:00:00+00:00"],
      ["chatgpt", "plus-month", "tr", "2099-01-01T00:00:00+00:00"],
    ],
  );
  const jp = feed.changes[0];
  assert.equal(jp.to.price, 99999);
  assert.ok(jp.pct > 0);
  assert.equal(jp.cny, Math.round(99999 * (third.fx.rates.CNY / third.fx.rates.JPY) * 100) / 100);
  assert.equal(feed.fx.source, third.fx.source);
  assert.equal(changeFeed(third, rows, 1).changes.length, 1);
});

test("the changes API and page list recorded changes, and the page is in the sitemap", async () => {
  const mf = await worker(ALL);
  workers.push(mf);
  const changes = async () => {
    const response = await mf.dispatchFetch("https://example.test/api/changes");
    assert.equal(response.status, 200);
    return (await response.json()) as ChangesResponse;
  };
  const first = base();
  await push(mf, first);
  assert.deepEqual((await changes()).changes, []);
  const empty = await (await mf.dispatchFetch("https://example.test/changes")).text();
  assert.match(empty, /开始记录，各地区价格还没有变化/);

  await push(mf, later(first, "2099-01-01T00:00:00+00:00", { app: "chatgpt", plan: "plus-month", region: "tr", price: 1 }));
  const feed = await changes();
  assert.equal(feed.changes.length, 1);
  assert.equal(feed.changes[0].app.name, "ChatGPT");
  const post = await mf.dispatchFetch("https://example.test/api/changes", { method: "POST", body: "{}" });
  assert.equal(post.status, 405);

  const html = await (await mf.dispatchFetch("https://example.test/changes")).text();
  assert.match(html, /<h1>App Store 价格动态<\/h1>/);
  assert.match(html, /<a href="\/apps\/chatgpt\/plus-month">ChatGPT Plus 月付<\/a>/);
  assert.doesNotMatch(html, /<!--price-changes-->/);
  const initial = JSON.parse(html.match(/<script type="application\/json" id="initial-data">(.*?)<\/script>/s)![1]);
  assert.equal(initial["/api/changes"].changes.length, 1);
});

test("without migration 0013 the changes API is empty rather than failing", async () => {
  const mf = await worker(ALL.filter((f) => !f.startsWith("0013")));
  workers.push(mf);
  const response = await mf.dispatchFetch("https://example.test/api/changes");
  assert.equal(response.status, 200);
  assert.deepEqual(((await response.json()) as ChangesResponse).changes, []);
});
