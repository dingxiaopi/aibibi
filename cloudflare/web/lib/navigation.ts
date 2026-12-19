import { splitLang } from "../../shared/i18n";
import { pageHref } from "./i18n";

/** One canonical URL format for legacy hashes, links and programmatic navigation. */
export function normalizePath(path: string) {
  return path
    .replace(/^#(?=\/)/, "")
    .replace(/^\/shop\//, "/shops/")
    .replace(/^\/official\/(?=[a-z0-9-]+(?:[?#]|$))/, "/apps/")
    .replace(/^\/official(?=[?#]|$)/, "/");
}
/** Match pages by pathname without the language prefix; keep the full route for search, review filters and analytics. */
export function routePath(route: string) {
  return splitLang(route.split("?")[0]).path;
}
export function readRoute() {
  const legacy = location.hash.startsWith("#/");
  const path = normalizePath(
    legacy ? location.hash : location.pathname + location.search,
  );
  if (legacy || path !== location.pathname + location.search)
    history.replaceState(history.state, "", path);
  return path;
}
export function navigate(to: string) {
  const path = pageHref(normalizePath(to));
  if (path === location.pathname + location.search) return;
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
