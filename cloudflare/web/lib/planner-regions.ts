/**
 * Connection point between the savings planner and 「我的地区」(ROADMAP stage 2).
 *
 * Until that feature is merged the planner keeps its own in-page region choice in
 * the URL. When 「我的地区」 stores the reader's regions in this browser, make
 * `readMyRegions` return them (or replace it with that feature's hook) and the
 * planner offers a one-click 「用我的地区」. Nothing else in the planner changes.
 */
export const MY_REGIONS_KEY = "bijia-my-regions";

/** The reader's saved region codes, lower case; empty when none are saved. */
export function readMyRegions(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(MY_REGIONS_KEY) ?? "[]");
    return Array.isArray(value)
      ? [...new Set(value.filter((c): c is string => typeof c === "string" && /^[a-z]{2}$/.test(c)))]
      : [];
  } catch {
    return [];
  }
}
