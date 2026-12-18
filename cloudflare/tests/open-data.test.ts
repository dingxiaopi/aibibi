import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import bundled from "../shared/official-prices.json";
import { planBoard, type Snapshot } from "../shared/app-prices";
import {
  CSV_COLUMNS,
  csvExport,
  csvField,
  embedCode,
  embedOptions,
  embedQuery,
  embedUrl,
} from "../shared/open-data";

const TOKEN = "t".repeat(32);
const ORIGIN = "https://example.test";
let mf: Miniflare;

/** The bundled observations, re-dated to now so the test does not depend on the calendar. */
function freshSnapshot(): Snapshot {
  const data = structuredClone(bundled) as unknown as Snapshot;
  const now = new Date().toISOString();
  data.collected_at = now;
  for (const row of data.prices) row.observed_at = now;
  return data;
}

/** Minimal CSV reader for the files under test (quoted fields, CRLF lines). */
function parseCsv(text: string) {
  // Exports start with a byte-order mark; Response.text() already drops it.
  if (text.charCodeAt(0) !== 0xfeff) text = `\uFEFF${text}`;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 1; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\r" && text[i + 1] === "\n") {
      row.push(field), rows.push(row), (row = []), (field = ""), i++;
    } else field += c;
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((name, i) => [name, r[i]])));
}

test("CSV fields are quoted when needed and never start a spreadsheet formula", () => {
  assert.equal(csvField("plain"), "plain");
  assert.equal(csvField('a,"b"'), '"a,""b"""');
  assert.equal(csvField("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvField("@SUM"), `"'@SUM"`);
  assert.equal(csvField(-1), "-1");
  assert.equal(csvField(null), "");
  assert.equal(csvField(Number.NaN), "");
});

test("the full CSV has one row per app, plan and region and never fills in a price", () => {
  const data = freshSnapshot();
  const now = Date.now();
  const file = csvExport(data, "/data/prices.csv", now)!;
  assert.equal(file.body.charCodeAt(0), 0xfeff);
  const rows = parseCsv(file.body);
  assert.equal(rows.length, data.plans.length * data.regions.length);
  assert.deepEqual(Object.keys(rows[0]), CSV_COLUMNS.map(([name]) => name));
  for (const row of rows) {
    if (row.status === "ok") {
      assert.ok(Number(row.local_price) > 0 && Number(row.cny) > 0 && row.observed_at && row.currency);
      assert.ok(Number(row.fx_per_usd) > 0 && Number(row.cny_per_usd) > 0);
    } else {
      assert.equal(row.local_price, "");
      assert.equal(row.cny, "");
      assert.equal(row.rank, "");
    }
    assert.match(row.source_url, /^https:\/\/apps\.apple\.com\//);
  }
  // Statuses match the ranking rules exactly.
  for (const app of data.apps)
    for (const plan of data.plans.filter((p) => p.app === app.id)) {
      const board = planBoard(data, app, plan, now);
      const mine = rows.filter((r) => r.app_id === app.id && r.plan_id === plan.id);
      assert.deepEqual(
        mine.filter((r) => r.status === "ok").map((r) => r.region_code),
        board.prices.map((p) => p.code),
      );
      for (const e of board.excluded) assert.equal(mine.find((r) => r.region_code === e.code)?.status, e.reason);
    }
  // ChatGPT is not listed in mainland China; Canada and the US list prices without tax.
  assert.equal(rows.find((r) => r.app_id === "chatgpt" && r.region_code === "cn")?.status, "unavailable");
  assert.equal(rows.find((r) => r.region_code === "us")?.tax_included, "no");
  assert.equal(rows.find((r) => r.region_code === "jp")?.tax_included, "yes");
});

test("a price that is too old is exported with its reason and original time, without the amount", () => {
  const data = freshSnapshot();
  const old = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const row = data.prices.find((p) => p.app === "chatgpt" && p.plan === "plus-month" && p.region === "jp")!;
  row.observed_at = old;
  const rows = parseCsv(csvExport(data, "/data/apps/chatgpt/plus-month.csv", Date.now())!.body);
  const jp = rows.find((r) => r.region_code === "jp")!;
  assert.equal(jp.status, "stale");
  assert.equal(jp.local_price, "");
  assert.equal(jp.observed_at, old);
  assert.equal(rows.length, data.regions.length);
});

test("plan and region CSVs reject unknown ids", () => {
  const data = freshSnapshot();
  assert.equal(csvExport(data, "/data/apps/chatgpt/nope.csv", Date.now()), null);
  assert.equal(csvExport(data, "/data/regions/zz.csv", Date.now()), null);
  const region = parseCsv(csvExport(data, "/data/regions/jp.csv", Date.now())!.body);
  assert.equal(region.length, data.plans.length);
  assert.ok(region.every((r) => r.region_code === "jp"));
});

test("embed options fall back to defaults and canonicalise to the shortest query", () => {
  assert.deepEqual(embedOptions(new URLSearchParams("rows=99&currency=eur&theme=pink")), {
    rows: 10,
    currency: "cny",
    theme: "light",
  });
  const options = embedOptions(new URLSearchParams("theme=dark&rows=5&currency=usd&utm_source=x"));
  assert.equal(embedQuery(options), "?rows=5&currency=usd&theme=dark");
  assert.equal(embedQuery(embedOptions(new URLSearchParams())), "");
  const code = embedCode(
    "https://aibibi.app",
    { id: "chatgpt", name: "ChatGPT" },
    { id: "plus-month", label: "ChatGPT Plus", period: "month" },
    options,
  );
  assert.ok(code.startsWith(`<iframe src="${embedUrl("https://aibibi.app", "chatgpt", "plus-month", options).replace(/&/g, "&amp;")}"`));
  assert.match(code, /title="ChatGPT Plus 月付 · App Store 各地区价格 · /);
});

const get = (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => mf.dispatchFetch(ORIGIN + path, { redirect: "manual", ...init });

before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: await workerScript(),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: crypto.randomUUID() },
      bindings: { PUBLIC_SITE: "true", EDGE_CACHE_SECONDS: "300", COLLECTOR_INGEST_TOKEN: TOKEN },
      serviceBindings: {
        ASSETS: async () =>
          new Response('<!doctype html><html><head><title>default</title></head><body><div id="root"></div></body></html>', {
            headers: { "Content-Type": "text/html" },
          }),
      },
    }),
  );
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
  const pushed = await get("/api/collector/official", {
    method: "PUT",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(freshSnapshot()),
  });
  assert.equal(pushed.status, 200);
});
after(() => mf?.dispose());

test("CSV downloads are public, cacheable, readable cross-origin and not indexed", async () => {
  for (const path of ["/data/prices.csv", "/data/apps/claude/pro-month.csv", "/data/regions/tr.csv"]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("Content-Type"), "text/csv; charset=utf-8");
    assert.match(response.headers.get("Content-Disposition")!, /^attachment; filename="[a-z0-9-]+\.csv"$/);
    assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], "UTF-8 byte-order mark");
    assert.ok(parseCsv(new TextDecoder().decode(bytes)).length > 0);
  }
  assert.equal((await get("/data/apps/claude/nope.csv")).status, 404);
  assert.equal((await get("/data/regions/zz.csv")).status, 404);
  const busted = await get("/data/prices.csv?nocache=1");
  assert.equal(busted.status, 301);
  assert.equal(busted.headers.get("Location"), `${ORIGIN}/data/prices.csv`);
});

test("open data accepts no writes", async () => {
  for (const path of ["/data/prices.csv", "/embed/chatgpt/plus-month", "/api/apps"]) {
    for (const method of ["POST", "PUT", "DELETE"]) {
      const response = await get(path, { method, body: "x" });
      assert.equal(response.status, 405, `${method} ${path}`);
    }
  }
});

test("the embed table can be framed anywhere, runs no script and links back", async () => {
  const response = await get("/embed/chatgpt/plus-month?rows=5&currency=usd");
  assert.equal(response.status, 200);
  const csp = response.headers.get("Content-Security-Policy")!;
  assert.match(csp, /frame-ancestors \*/);
  assert.match(csp, /default-src 'none'/);
  assert.equal(response.headers.get("X-Frame-Options"), null);
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
  const html = await response.text();
  assert.doesNotMatch(html, /<script/i);
  assert.equal((html.match(/<tbody>.*<\/tbody>/s)![0].match(/<tr/g) || []).length, 5);
  assert.match(html, /\$\d/);
  assert.match(html, /来自 AI比比 ↗<\/a>/);
  assert.match(html, /href="https:\/\/canonical\.test\/apps\/chatgpt\/plus-month"|href="https:\/\/example\.test\/apps\/chatgpt\/plus-month"/);
  assert.match(html, /href="https:\/\/apps\.apple\.com\//);
  assert.match(html, /采集于 \d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC\+8\)/);
});

test("embed addresses are canonical: the plan is explicit and only known options stay", async () => {
  const featured = await get("/embed/chatgpt");
  assert.equal(featured.status, 301);
  assert.equal(featured.headers.get("Location"), `${ORIGIN}/embed/chatgpt/plus-month`);
  const messy = await get("/embed/chatgpt/plus-month?theme=dark&x=1&rows=10");
  assert.equal(messy.headers.get("Location"), `${ORIGIN}/embed/chatgpt/plus-month?theme=dark`);
  assert.equal((await get("/embed/chatgpt/nope")).status, 404);
  assert.equal((await get("/embed/nope/plus-month")).status, 404);
});

test("CSV and embed responses come from the edge cache on repeat", async () => {
  for (const path of ["/data/apps/gemini/pro-month.csv", "/embed/gemini/pro-month"]) {
    assert.equal((await get(path)).headers.get("X-Cache"), "miss", path);
    const again = await get(path);
    assert.match(again.headers.get("X-Cache")!, /^(memory|edge)$/, path);
    assert.equal(again.headers.get("Cache-Control"), "public, max-age=300");
  }
});

test("public JSON reads allow cross-origin reading; the collector endpoint does not", async () => {
  assert.equal((await get("/api/apps")).headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal((await get("/api/collector/official")).headers.get("Access-Control-Allow-Origin"), null);
});

test("the developer page documents endpoints, CSV files, embedding and terms", async () => {
  const response = await get("/developers");
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const text of ["/api/apps/{app}", "/data/prices.csv", "/data/apps/chatgpt/plus-month.csv", "/data/regions/jp.csv", "使用条款", "&lt;iframe src="])
    assert.ok(html.includes(text), text);
  const sitemap = await (await get("/sitemap.xml")).text();
  assert.match(sitemap, /\/developers<\/loc>/);
});

test("open-data paths reach the Worker before static assets", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const list = config.match(/"run_worker_first":\s*\[([^\]]*)\]/)![1];
  const patterns = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const covered = (path: string) =>
    patterns.some((p) => (p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p));
  for (const path of ["/developers", "/data/prices.csv", "/data/apps/chatgpt/plus-month.csv", "/embed/chatgpt/plus-month"])
    assert.ok(covered(path), path);
});
