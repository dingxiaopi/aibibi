/**
 * Which recorded price changes this reader has already been shown, kept only in
 * this browser: the newest observation time on the changes page at the last visit.
 */
const KEY = "bijia-changes-seen";
type Change = { at: string };

const newest = (changes: Change[]) =>
  changes.reduce<string | null>((a, c) => (!a || Date.parse(c.at) > Date.parse(a) ? c.at : a), null);

/** Changes newer than the last seen one; none when nothing was stored. */
export function unseenChanges<T extends Change>(changes: T[], seen: string | null): T[] {
  const at = seen ? Date.parse(seen) : NaN;
  return Number.isFinite(at) ? changes.filter((c) => Date.parse(c.at) > at) : [];
}

export function readSeen(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Remember everything listed as seen. `since` stands in when no change is recorded yet. */
export function markSeen(changes: Change[], since: string | null) {
  const at = newest(changes) ?? since;
  if (!at) return;
  try {
    localStorage.setItem(KEY, at);
  } catch {
    /* Nothing is remembered. */
  }
}
