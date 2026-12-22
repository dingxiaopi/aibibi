/** Page chunks: loaded once each, for the current route first and the rest when the browser is idle. */
import type { PageSection } from "../../shared/page-files";

const LOADERS = {
  "": () => import("../pages/store-home"),
  apps: () => import("../pages/store-app"),
  regions: () => import("../pages/store-regions"),
  tiers: () => import("../pages/store-tiers"),
  planner: () => import("../pages/store-planner"),
  changes: () => import("../pages/store-changes"),
  map: () => import("../pages/store-map"),
  "data-health": () => import("../pages/store-data-health"),
  about: () => import("../pages/store-about"),
  guide: () => import("../pages/store-guide"),
  developers: () => import("../pages/store-developers"),
} satisfies Record<PageSection, () => Promise<unknown>>;
type Modules = { [K in PageSection]: Awaited<ReturnType<(typeof LOADERS)[K]>> };

const loaded = new Map<PageSection, Promise<unknown>>();

/** The same promise on every call, as React's `use` needs; a failed load is tried again next time. */
export function loadPage<K extends PageSection>(section: K): Promise<Modules[K]> {
  let page = loaded.get(section);
  if (!page) {
    page = LOADERS[section]();
    loaded.set(section, page);
    page.catch(() => loaded.delete(section));
  }
  return page as Promise<Modules[K]>;
}

/** Fetch the other pages once the current one is done, so later navigation does not wait. */
export function prefetchPages() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const idle: (run: () => void) => unknown =
    typeof requestIdleCallback === "function" ? requestIdleCallback : (run) => setTimeout(run, 2_000);
  idle(() => {
    for (const section of Object.keys(LOADERS) as PageSection[]) void loadPage(section).catch(() => {});
  });
}
