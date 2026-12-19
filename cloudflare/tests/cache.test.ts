import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
import { cacheKey } from "../src/cache";
let mf: Miniflare;
const call = (
  path: string,
  init?: { method?: string; body?: string; headers?: Record<string, string> },
) => mf.dispatchFetch(`https://example.test${path}`, init);
before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: await workerScript(),
      compatibilityDate: "2026-10-13",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: { DB: "cache" },
      bindings: { PUBLIC_SITE: "true", EDGE_CACHE_SECONDS: "300" },
      serviceBindings: {
        ASSETS: async () =>
          new Response(
            "<!doctype html><html><head></head><body></body></html>",
            {
              headers: { "Content-Type": "text/html" },
            },
          ),
      },
    }),
  );
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
    await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
});
after(async () => mf?.dispose());

test("public reads are served from cache without touching the client cache policy", async () => {
  const first = await call("/api/apps");
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("X-Cache"), "miss");
  // Read each body before the next request: an unread one may be discarded by the client.
  const original = await first.json();
  const second = await call("/api/apps");
  assert.notEqual(second.headers.get("X-Cache"), "miss");
  assert.equal(second.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await second.json(), original);
  const page = await call("/");
  await call("/");
  assert.notEqual((await call("/")).headers.get("X-Cache"), "miss");
  assert.equal(page.headers.get("Cache-Control"), "public, max-age=300");
});

test("private and write requests bypass the cache", async () => {
  assert.equal((await call("/api/collector/official")).headers.get("X-Cache"), null);
  const write = await call("/api/collector/official", { method: "PUT", body: "{}" });
  assert.equal(write.status, 401);
  assert.equal(write.headers.get("X-Cache"), null);
  // Unknown pages are never cached.
  assert.equal((await call("/nope")).headers.get("X-Cache"), null);
});

test("tracking links share a cache entry while functional query parameters stay separate", async () => {
  const first = await call("/api/regions/tr?view=a&q=cache-check&utm_source=one");
  assert.equal(first.headers.get("X-Cache"), "miss");
  const original = await first.json();
  const tracking = await call("/api/regions/tr?q=cache-check&view=a&utm_source=two&fbclid=ignored");
  assert.notEqual(tracking.headers.get("X-Cache"), "miss");
  assert.deepEqual(await tracking.json(), original);
  const functional = await call("/api/regions/tr?view=b&q=cache-check");
  assert.equal(functional.headers.get("X-Cache"), "miss");
  assert.equal(tracking.headers.get("X-Public-Cache-Expires"), null);
});

test("Cookie and Authorization requests neither use nor populate public caches", async () => {
  const credentials: Record<string, string>[] = [
    { Cookie: "session=test" },
    { Authorization: "Bearer test" },
  ];
  for (const headers of credentials) {
    for (const path of ["/api/apps?auth-check=1", "/?auth-check=1"]) {
      const response = await call(path, { headers });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("X-Cache"), null);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    }
  }
  const anonymous = await call("/api/apps?auth-check=1");
  assert.equal(anonymous.headers.get("X-Cache"), "miss");
  const signedIn = await call("/api/apps?auth-check=1", {
    headers: { Cookie: "session=test" },
  });
  assert.equal(signedIn.headers.get("X-Cache"), null);
});

test("deployment cache namespaces change on release and retain explicit cache-busting parameters", () => {
  const version = (id: string) => ({ CF_VERSION_METADATA: { id } }) as Env;
  const request = new Request(
    "https://example.test/?cb=123&utm_campaign=ignored",
  );
  assert.notEqual(
    cacheKey(request, version("old")),
    cacheKey(request, version("new")),
  );
  assert.equal(
    new URL(cacheKey(request, version("new"))).searchParams.get("cb"),
    "123",
  );
  assert.equal(
    new URL(cacheKey(request, version("new"))).searchParams.has("utm_campaign"),
    false,
  );
});
