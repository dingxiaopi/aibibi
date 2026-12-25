import assert from "node:assert/strict";
import test from "node:test";
import { markSeen, readSeen, unseenChanges } from "../web/lib/seen-changes";

const at = (day: string) => ({ at: `2026-12-${day}T00:00:00+00:00` });

test("only changes after the last seen one are new; a first visit has none", () => {
  const changes = [at("20"), at("18"), at("12")];
  assert.deepEqual(unseenChanges(changes, null), []);
  assert.deepEqual(unseenChanges(changes, "garbage"), []);
  // The same moment written another way is not new.
  assert.deepEqual(unseenChanges(changes, "2026-12-18T00:00:00Z"), [at("20")]);
  assert.deepEqual(unseenChanges(changes, at("20").at), []);
});

test("the newest listed change is remembered, or the start of the records without any", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
  markSeen([], null);
  assert.equal(readSeen(), null);
  markSeen([], at("01").at);
  assert.equal(readSeen(), at("01").at);
  markSeen([at("12"), at("20"), at("18")], null);
  assert.equal(readSeen(), at("20").at);
});
