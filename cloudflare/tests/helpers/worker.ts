import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

import bundled from "../../shared/official-prices.json" with { type: "json" };

const workers = new Map<string, Promise<string>>();
const testSite = {
  ...JSON.parse(readFileSync(new URL("../../../config/site.json", import.meta.url), "utf8")),
  url: "https://canonical.test", redirectHosts: ["alias.test", "worker.test"],
};

/**
 * One hour after the bundled snapshot was collected. Tests that read the
 * bundled prices through the Worker run at this time, so whether a price is
 * fresh depends on the fixture and never on the day the tests run.
 */
export const FIXTURE_NOW = Date.parse(bundled.collected_at) + 3_600_000;

/**
 * Inside the Worker bundle only, `Date.now()` and `new Date()` return a fixed
 * time. A module-level `Date` shadows the global one, so nothing outside the
 * bundle (Miniflare, the test runner) is affected.
 */
const frozenClock = (now: number) =>
  `const Date = ((Real) => class Date extends Real {
  constructor(...args) { if (args.length) super(...args); else super(${now}); }
  static now() { return ${now}; }
})(globalThis.Date);`;

/**
 * Test the current source without writing to the protected .generated/ tree.
 * Pass `clock` to freeze the Worker's clock, e.g. at FIXTURE_NOW.
 */
export function workerScript(site?: Record<string, unknown>, clock?: { now: number }) {
  const key = JSON.stringify([site ?? null, clock?.now ?? null]);
  const cached = workers.get(key);
  if (cached) return cached;
  const result = build({
    entryPoints: [
      fileURLToPath(new URL("../../src/index.ts", import.meta.url)),
    ],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
    ...(clock ? { banner: { js: frozenClock(clock.now) } } : {}),
    plugins: [{ name: "isolated-instance", setup(builder) {
      builder.onLoad({ filter: /[/\\]\.local[/\\]site\.json$/ }, () => ({
        contents: JSON.stringify({ ...testSite, ...site }), loader: "json",
      }));
      // Share-image WebAssembly is not loaded here; tests/og-image.test.ts draws with the real modules.
      builder.onResolve({ filter: /\.wasm$/ }, (args) => ({ path: args.path, namespace: "wasm-stub" }));
      builder.onLoad({ filter: /.*/, namespace: "wasm-stub" }, () => ({ contents: "export default null;", loader: "js" }));
    }}],
  }).then((result) => result.outputFiles[0].text);
  workers.set(key, result);
  return result;
}
