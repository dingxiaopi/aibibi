import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { workerScript } from "./helpers/worker";
// @ts-expect-error Shared CLI modules are plain JavaScript.
import { loadSiteConfig } from "../scripts/lib/instance.mjs";

test("public site defaults disable analytics; local overrides contain only public fields", () => {
  const directory = mkdtempSync(join(tmpdir(), "aibibi-site-"));
  try {
    const path = join(directory, "site.json");
    writeFileSync(path, JSON.stringify({ name: "My comparison", url: "https://compare.example", secret: "do-not-bundle" }));
    const site = loadSiteConfig({ BIJIA_SITE_CONFIG: path });
    assert.equal(site.name, "My comparison");
    assert.equal(site.analyticsScript, "");
    assert.equal(site.analyticsId, "");
    assert.equal(site.secret, undefined);
    writeFileSync(path, JSON.stringify({ url: "https://compare.example/path" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /origin/);
    writeFileSync(path, JSON.stringify({ analyticsScript: "http://tracking.example/script.js" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /HTTPS/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("operator links are off by default and validated when set", () => {
  const directory = mkdtempSync(join(tmpdir(), "aibibi-site-"));
  try {
    const path = join(directory, "site.json");
    writeFileSync(path, JSON.stringify({}));
    const site = loadSiteConfig({ BIJIA_SITE_CONFIG: path });
    assert.equal(site.telegramGroup, "");
    assert.equal(site.siteNetwork, "");
    writeFileSync(path, JSON.stringify({ telegramGroup: "https://t.me/+abc", telegramQr: "/brand/qr.png", siteNetwork: "https://example.com/sites.json" }));
    assert.equal(loadSiteConfig({ BIJIA_SITE_CONFIG: path }).telegramQr, "/brand/qr.png");
    writeFileSync(path, JSON.stringify({ siteNetwork: "http://example.com/sites.json" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /HTTPS/);
    writeFileSync(path, JSON.stringify({ telegramQr: "https://example.com/qr.png" }));
    assert.throws(() => loadSiteConfig({ BIJIA_SITE_CONFIG: path }), /local asset/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test("demo instances render the bundled App Store snapshot but are never indexed", async () => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: await workerScript({ demo: true, name: "Demo instance" }),
    compatibilityDate: "2026-10-13", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "instance-demo-test" }, bindings: { PUBLIC_SITE: "true" },
    serviceBindings: { ASSETS: async () => new Response('<html><head><title>default</title></head><body><div id="root"></div></body></html>',
      { headers: { "Content-Type": "text/html" } }) },
    outboundService: async () => { throw Error("No live store access in demo tests"); },
  }));
  try {
    const db = await mf.getD1Database("DB");
    for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort())
      await db.exec(readFileSync(`migrations/${file}`, "utf8").replace(/^--.*$/gm, "").replace(/\n/g, " "));
    const data = await (await mf.dispatchFetch("https://demo.test/api/apps")).json() as { apps: { id: string }[] };
    assert.deepEqual(data.apps.map((app) => app.id), ["chatgpt", "claude", "gemini", "grok", "perplexity", "copilot", "poe", "mistral", "characterai"]);
    const page = await (await mf.dispatchFetch("https://demo.test/")).text();
    assert.match(page, /Demo instance/);
    assert.match(page, /noindex, nofollow/);
    assert.equal(await (await mf.dispatchFetch("https://demo.test/robots.txt")).text(), "User-agent: *\nDisallow: /\n");
  } finally {
    await mf.dispose();
  }
});
