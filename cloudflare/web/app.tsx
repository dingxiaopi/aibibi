import * as React from "react";
import { readRoute, routePath } from "./lib/navigation";
import { SiteShell } from "./components/site-shell";
import { Loading } from "./components/loading";
import { UmamiAnalytics } from "./components/umami";
import { MyRegionsDialog } from "./components/my-regions";
import { StoreHome } from "./pages/store-home";
import { StoreApp } from "./pages/store-app";
import { StoreRegion, StoreRegions } from "./pages/store-regions";
import { StoreAbout } from "./pages/store-about";
import { StoreChanges } from "./pages/store-changes";
import { StoreTiers } from "./pages/store-tiers";
import { StoreDataHealth } from "./pages/store-data-health";
import { StoreDevelopers } from "./pages/store-developers";
import { StorePlanner } from "./pages/store-planner";
import { StoreMap } from "./pages/store-map";
import { NotFound } from "./pages/store-not-found";

const SEGMENT = "([a-z0-9-]{1,40})";
const APP_ROUTE = new RegExp(`^/apps/${SEGMENT}(?:/${SEGMENT})?$`);
const REGION_ROUTE = new RegExp(`^/regions/${SEGMENT}$`);
const TIER_ROUTE = new RegExp(`^/tiers(?:/${SEGMENT})?$`);
const MAP_ROUTE = new RegExp(`^/map(?:/${SEGMENT}(?:/${SEGMENT})?)?$`);

function page(path: string) {
  if (path === "/") return <StoreHome />;
  if (path === "/regions") return <StoreRegions />;
  if (path === "/about") return <StoreAbout />;
  if (path === "/changes") return <StoreChanges />;
  if (path === "/data-health") return <StoreDataHealth />;
  if (path === "/developers") return <StoreDevelopers />;
  if (path === "/planner") return <StorePlanner />;
  const app = APP_ROUTE.exec(path);
  if (app) return <StoreApp key={app[1]} app={app[1]} plan={app[2]} />;
  const map = MAP_ROUTE.exec(path);
  if (map) return <StoreMap app={map[1]} plan={map[2]} />;
  const tier = TIER_ROUTE.exec(path);
  if (tier) return <StoreTiers tier={tier[1]} />;
  const region = REGION_ROUTE.exec(path);
  if (region) return <StoreRegion key={region[1]} code={region[1]} />;
  return <NotFound />;
}

export function App() {
  React.useEffect(() => {
    const update = () => {
      document.documentElement.dataset.background = String(document.hidden);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const [route, setRoute] = React.useState(readRoute);
  const path = routePath(route);
  const [dark, setDark] = React.useState(() => {
    try {
      return localStorage.getItem("bijia-theme-v2") !== "light";
    } catch {
      return true;
    }
  });
  React.useEffect(() => {
    const fn = () => setRoute(readRoute());
    addEventListener("popstate", fn);
    addEventListener("hashchange", fn);
    return () => {
      removeEventListener("hashchange", fn);
      removeEventListener("popstate", fn);
    };
  }, []);
  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const color = themeColor?.dataset[dark ? "dark" : "light"];
    if (themeColor && color) themeColor.content = color;
    try {
      localStorage.setItem("bijia-theme-v2", dark ? "dark" : "light");
    } catch {}
  }, [dark]);
  // Switching plans or tiers keeps the scroll position; changing page starts at the top.
  const pageKey = path.replace(/^(\/apps\/[^/]+)\/.*/, "$1").replace(/^\/tiers\/.*/, "/tiers").replace(/^\/map\/.*/, "/map");
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pageKey]);
  return (
    <>
      <SiteShell path={path} dark={dark} onTheme={() => setDark((v) => !v)}>
        <React.Suspense fallback={<Loading />}>{page(path)}</React.Suspense>
      </SiteShell>
      <MyRegionsDialog />
      <UmamiAnalytics path={route} />
    </>
  );
}
