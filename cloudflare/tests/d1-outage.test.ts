/** D1 outages: the last good prices stay, and stand-in answers are never cached. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cached } from "../src/cache";
import bundled from "../shared/official-prices.json";

const PUSHED_AT = "2099-01-02T03:04:05+00:00";
const body = JSON.stringify({ ...bundled, collected_at: PUSHED_AT });
let error: string | null = null;
const read = async <T>(value: T) => {
  if (error) throw new Error(error);
  return value;
};
const statement = {
  bind: () => statement,
  first: () => read({ collected_at: PUSHED_AT, sha256: "pushed", body }),
  all: () => read({ results: [] }),
};
const env = { DB: { prepare: () => statement }, PUBLIC_SITE: "true", EDGE_CACHE_SECONDS: "300" } as unknown as Env;

const stored: string[] = [];
const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
before(() => {
  (globalThis as { caches?: unknown }).caches = {
    default: { match: async () => undefined, put: async (key: string) => void stored.push(key) },
  };
});
const answer = (path: string, make: () => Promise<unknown>) =>
  cached(new Request(`https://example.test${path}`), env, ctx, async () =>
    Response.json(await make(), { headers: { "Cache-Control": "public, max-age=300" } }),
  );

test("an outage keeps the last good snapshot; a cold start shows the bundled one uncached", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2099-01-03T00:00:00Z") });
  const { loadSnapshot } = await import("../src/official-data");
  const collected = async () => (await loadSnapshot(env)).collected_at;

  error = "D1_ERROR: network connection lost";
  for (const attempt of ["first", "within the retry pause"]) {
    const cold = await answer("/cold", collected);
    assert.equal(await cold.json(), bundled.collected_at, attempt);
    assert.equal(cold.headers.get("Cache-Control"), "no-store", attempt);
  }
  assert.deepEqual(stored, []);

  error = null;
  t.mock.timers.tick(5_000);
  const recovered = await answer("/cold", collected);
  assert.equal(await recovered.json(), PUSHED_AT);
  assert.equal(recovered.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal(stored.length, 1);

  error = "D1_ERROR: network connection lost";
  t.mock.timers.tick(60_000);
  const warm = await answer("/warm", collected);
  assert.equal(await warm.json(), PUSHED_AT);
  assert.equal(warm.headers.get("Cache-Control"), "public, max-age=300");
});

test("an empty history from an outage is not cached; a missing table is simply no history", async () => {
  const { readAllHistory } = await import("../src/price-history");
  const count = stored.length;
  error = "D1_ERROR: network connection lost";
  const outage = await answer("/history-outage", () => readAllHistory(env));
  assert.deepEqual(await outage.json(), []);
  assert.equal(outage.headers.get("Cache-Control"), "no-store");
  assert.equal(stored.length, count);
  error = "D1_ERROR: no such table: price_history";
  const early = await answer("/history-early", () => readAllHistory(env));
  assert.equal(early.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal(stored.length, count + 1);
});
