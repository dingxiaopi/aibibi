/**
 * "My regions": App Store regions the visitor has an account in, kept only in
 * this browser's localStorage. Nothing is sent to the server, so the
 * server-rendered pages and their SEO stay the same for every visitor.
 *
 * The pure helpers take a plan board and pick prices that are already
 * comparable; regions without a comparable price keep their recorded reason.
 */
import * as React from "react";
import type { Excluded, PlanBoard, RankedPrice } from "../../shared/app-prices";

export const MY_REGIONS_KEY = "bijia-my-regions";
/** Enough for anyone with several Apple accounts; keeps highlights meaningful. */
export const MY_REGIONS_LIMIT = 12;
const CODE = /^[a-z0-9-]{1,40}$/;

/** Saved codes, deduplicated and in the order they were added; anything malformed is dropped. */
export function parseMyRegions(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const code of value)
    if (typeof code === "string" && CODE.test(code) && !out.includes(code) && out.length < MY_REGIONS_LIMIT)
      out.push(code);
  return out;
}

/** Adds or removes one region; adding beyond the limit leaves the list unchanged. */
export function toggleRegion(codes: readonly string[], code: string): string[] {
  if (codes.includes(code)) return codes.filter((c) => c !== code);
  if (!CODE.test(code) || codes.length >= MY_REGIONS_LIMIT) return [...codes];
  return [...codes, code];
}

/** Stable: my regions first (each group keeps its original order). */
export function mineFirst<T extends { code: string }>(items: readonly T[], codes: readonly string[]): T[] {
  if (!codes.length) return [...items];
  const mine = new Set(codes);
  return [...items.filter((i) => mine.has(i.code)), ...items.filter((i) => !mine.has(i.code))];
}

export type MineInBoard = {
  /** Comparable prices in my regions, cheapest first (board order). */
  priced: RankedPrice[];
  /** My regions without a comparable price, with the recorded reason. */
  missing: Excluded[];
  /** Saved codes the board does not list at all (e.g. a region no longer registered). */
  unknown: string[];
  cheapest: RankedPrice | null;
};

/** My regions on one plan board. Only ranked (comparable) prices can be the cheapest. */
export function mineInBoard(board: Pick<PlanBoard, "prices" | "excluded">, codes: readonly string[]): MineInBoard {
  const mine = new Set(codes);
  const priced = board.prices.filter((p) => mine.has(p.code));
  const missing = board.excluded.filter((e) => mine.has(e.code));
  const listed = new Set([...priced, ...missing].map((r) => r.code));
  return { priced, missing, unknown: codes.filter((c) => !listed.has(c)), cheapest: priced[0] ?? null };
}

/** Percent the cheapest of my regions costs above the global lowest (converted CNY); 0 when it is the lowest. */
export function aboveLowest(mine: RankedPrice, lowest: RankedPrice | null): number | null {
  if (!lowest || !(lowest.cny > 0)) return null;
  if (mine.code === lowest.code || mine.cny <= lowest.cny) return 0;
  return Math.round((mine.cny / lowest.cny - 1) * 100);
}

const listeners = new Set<() => void>();
let cache: { raw: string | null; codes: string[] } = { raw: null, codes: [] };

/** The saved regions right now, outside React (e.g. to seed a page's initial state). */
export function readMyRegions(): string[] {
  return read();
}

function read(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(MY_REGIONS_KEY);
  } catch {
    return cache.codes;
  }
  // useSyncExternalStore needs the same array while storage is unchanged.
  if (raw !== cache.raw) cache = { raw, codes: parseMyRegions(raw) };
  return cache.codes;
}

function write(codes: string[]) {
  const raw = JSON.stringify(codes);
  try {
    localStorage.setItem(MY_REGIONS_KEY, raw);
  } catch {
    /* Private mode or storage disabled: keep the list for this page view only. */
  }
  cache = { raw, codes };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the list.
  const onStorage = (event: StorageEvent) => {
    if (event.key === MY_REGIONS_KEY || event.key === null) listener();
  };
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", onStorage);
  };
}

const EMPTY: string[] = [];

/** The saved regions, shared by every component and tab. */
export function useMyRegions() {
  const codes = React.useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = React.useCallback((code: string) => write(toggleRegion(read(), code)), []);
  const set = React.useCallback((next: string[]) => write(parseMyRegions(JSON.stringify(next))), []);
  return { codes, toggle, set, has: (code: string) => codes.includes(code) };
}

const OPEN_EVENT = "bijia:my-regions";
/** Opens the "my regions" dialog from anywhere (sidebar, search, page buttons). */
export function openMyRegions() {
  dispatchEvent(new Event(OPEN_EVENT));
}
export function onOpenMyRegions(listener: () => void) {
  addEventListener(OPEN_EVENT, listener);
  return () => removeEventListener(OPEN_EVENT, listener);
}

/** Search words that find the "my regions" entry in the site search. */
export const MY_REGIONS_SEARCH = ["我的地区", "收藏地区", "收藏", "我的账号", "账号", "账户", "my regions", "favorite"];
