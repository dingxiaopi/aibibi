/**
 * Search box matching, shared by the site search and every region filter.
 * A query is split at spaces and each word must match some field, so
 * "claude 年付" finds "Claude Max 5x 年付". Pure functions.
 */
import { REGION_NAMES_EN } from "./names-en";
import { regionAliases } from "./search-words";

export const searchWords = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);

/** Every word of the query appears in at least one field; an empty query matches everything. */
export function matchText(query: string, ...fields: string[]) {
  const lower = fields.map((f) => f.toLowerCase());
  return searchWords(query).every((word) => lower.some((f) => f.includes(word)));
}

/** Latin names match at the start of a word, so "us" does not find "Australia". */
export const nameMatches = (name: string, word: string) =>
  /^[\x00-\x7f]*$/.test(name) ? name.split(/[\s.]+/).some((part) => part.startsWith(word)) : name.includes(word);

/** A region by its displayed or English name, a nickname, its code, or its currency's code or name. */
export function matchRegion(query: string, region: { code: string; name: string; currency: string }) {
  const names = [region.name, REGION_NAMES_EN[region.code] ?? "", ...regionAliases(region)].map((n) => n.toLowerCase());
  const currency = region.currency.toLowerCase();
  return searchWords(query).every(
    (word) =>
      word === region.code ||
      (word.length >= 2 && currency.startsWith(word)) ||
      names.some((name) => nameMatches(name, word)),
  );
}
