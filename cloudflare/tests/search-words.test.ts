import assert from "node:assert/strict";
import test from "node:test";
import store from "../../config/app-store.json";
import { APP_ALIASES, misspelt } from "../shared/search-words";
import { matchRegion } from "../shared/text-match";

const found = (query: string) => store.regions.filter((r) => matchRegion(query, r)).map((r) => r.code);

test("regions are found by nickname and by the name of their currency", () => {
  assert.deepEqual(found("土区"), ["tr"]);
  assert.deepEqual(found("里拉"), ["tr"]);
  assert.deepEqual(found("日元"), ["jp"]);
  assert.deepEqual(found("uk"), ["gb", "ua"], "the start of Ukraine matches as well");
  assert.ok(found("比索").includes("ph") && !found("比索").includes("us"));
  assert.ok(found("欧元").includes("de"));
  assert.deepEqual(found("try"), ["tr"]);
});

test("aliases belong to registered apps, and no nickname points at two regions", () => {
  const ids = new Set(store.apps.map((a) => a.id));
  for (const id of Object.keys(APP_ALIASES)) assert.ok(ids.has(id), id);
  for (const name of ["美区", "日区", "港区", "台区", "国区", "土区", "菲区", "尼区", "印区", "韩区", "英区"])
    assert.equal(found(name).length, 1, name);
});

test("one slip still finds an app; short or different words do not", () => {
  for (const [typed, name] of [["chatgtp", "ChatGPT"], ["cladue", "Claude"], ["gemni", "Gemini"], ["preplexity", "Perplexity"]])
    assert.ok(misspelt(typed, name), typed);
  for (const [typed, name] of [["pro", "Poe"], ["cloud", "Claude"], ["chatgpt", "ChatGPT"], ["日本", "Poe"], ["mini", "Gemini"]])
    assert.ok(!misspelt(typed, name), typed);
});
