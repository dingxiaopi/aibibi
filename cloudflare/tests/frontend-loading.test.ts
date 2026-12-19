import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PAGE_FILES, pageSection } from "../shared/page-files";
import { matchRegion, matchText } from "../shared/text-match";
import { localize } from "../shared/names-en";
import { readParam, writeParam } from "../web/lib/use-query-param";
import config from "../../config/app-store.json";

const regions = config.regions as { code: string; name: string; currency: string }[];
const found = (query: string, list = regions) => list.filter((r) => matchRegion(query, r)).map((r) => r.code);

test("every page section has its module, and the browser loader imports the same file", () => {
  const loader = readFileSync(new URL("../web/lib/pages.ts", import.meta.url), "utf8");
  for (const [section, file] of Object.entries(PAGE_FILES)) {
    assert.ok(existsSync(new URL(`../web/pages/${file}.tsx`, import.meta.url)), file);
    assert.ok(loader.includes(`import("../pages/${file}")`), file);
    assert.equal(pageSection(`/${section}`), section);
  }
  assert.equal(pageSection("/apps/chatgpt/plus-month"), "apps");
  assert.equal(pageSection("/nope"), null);
  assert.equal(pageSection("/constructor"), null);
});

test("search matches every word in any order, across fields", () => {
  assert.ok(matchText("claude 年付", "Claude Max 5x 年付", "Anthropic"));
  assert.ok(matchText("年付  CLAUDE", "Claude Max 5x 年付"));
  assert.ok(matchText("", "anything"));
  assert.ok(!matchText("claude 月付", "Claude Max 5x 年付"));
});

test("regions are found by Chinese or English name, code and currency", () => {
  for (const query of ["土耳其", "turkey", "Turk", "tr", "TRY"]) assert.ok(found(query).includes("tr"), query);
  assert.deepEqual(found("united kingdom"), ["gb"]);
  assert.ok(!found("us").includes("au"), "a code is not matched inside another name");
  assert.ok(found("us").includes("us"));
  assert.equal(found("").length, regions.length);
  assert.deepEqual(found("nowhere"), []);
  const english = localize(regions, "en");
  assert.deepEqual(found("turkey", english), ["tr"]);
  assert.ok(!found("us", english).includes("au"));
});

test("page options in the address accept known values only and keep other parameters", () => {
  const views = ["regions", "history", "plans"];
  assert.equal(readParam("?view=history", "view", "regions", views), "history");
  assert.equal(readParam("?view=nope", "view", "regions", views), "regions");
  assert.equal(readParam("?app=%3Cscript%3E", "app", "all"), "all");
  assert.equal(writeParam("?utm_source=x", "dir", "down", "all"), "?utm_source=x&dir=down");
  assert.equal(writeParam("?dir=down", "dir", "all", "all"), "");
});
