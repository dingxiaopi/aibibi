/**
 * The page module (web/pages/*.tsx) behind each first path segment. Pages are
 * separate chunks: the browser loads them through web/lib/pages.ts, and the
 * build (vite.config.ts) lists their files in index.html so the current page's
 * chunk is requested together with the app instead of after it.
 */
export const PAGE_FILES = {
  "": "store-home",
  apps: "store-app",
  regions: "store-regions",
  tiers: "store-tiers",
  planner: "store-planner",
  changes: "store-changes",
  map: "store-map",
  "data-health": "store-data-health",
  about: "store-about",
  guide: "store-guide",
  developers: "store-developers",
} as const;
export type PageSection = keyof typeof PAGE_FILES;

/** The section of a page path without its language prefix; null when no page has it. */
export function pageSection(path: string): PageSection | null {
  const segment = path.split("/")[1] ?? "";
  return Object.hasOwn(PAGE_FILES, segment) ? (segment as PageSection) : null;
}
