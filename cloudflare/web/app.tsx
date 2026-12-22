import * as React from "react";
import { readRoute, routePath } from "./lib/navigation";
import { SiteShell } from "./components/site-shell";
import { Loading } from "./components/loading";
import { UmamiAnalytics } from "./components/umami";
import { NotFound } from "./pages/store-not-found";
import { PageBoundary } from "./components/page-boundary";
// Shared by most pages. Loaded here so it always precedes the styles of a single page, whichever page opens first.
import "./pages/app-store.css";
import { loadPage } from "./lib/pages";
import { pageSection } from "../shared/page-files";

const SEGMENT = "([a-z0-9-]{1,40})";
const APP_ROUTE = new RegExp(`^/apps/${SEGMENT}(?:/${SEGMENT})?$`);
const REGION_ROUTE = new RegExp(`^/regions/${SEGMENT}$`);
const TIER_ROUTE = new RegExp(`^/tiers(?:/${SEGMENT})?$`);
const MAP_ROUTE = new RegExp(`^/map(?:/${SEGMENT}(?:/${SEGMENT})?)?$`);

/** The page of a path; its chunk is loaded first (main.tsx loads the opening page's before rendering). */
function Page({ path }: { path: string }) {
  if (path === "/") {
    const { StoreHome } = React.use(loadPage(""));
    return <StoreHome />;
  }
  if (path === "/about") {
    const { StoreAbout } = React.use(loadPage("about"));
    return <StoreAbout />;
  }
  if (path === "/guide") {
    const { StoreGuide } = React.use(loadPage("guide"));
    return <StoreGuide />;
  }
  if (path === "/changes") {
    const { StoreChanges } = React.use(loadPage("changes"));
    return <StoreChanges />;
  }
  if (path === "/data-health") {
    const { StoreDataHealth } = React.use(loadPage("data-health"));
    return <StoreDataHealth />;
  }
  if (path === "/developers") {
    const { StoreDevelopers } = React.use(loadPage("developers"));
    return <StoreDevelopers />;
  }
  if (path === "/planner") {
    const { StorePlanner } = React.use(loadPage("planner"));
    return <StorePlanner />;
  }
  const app = APP_ROUTE.exec(path);
  if (app) {
    const { StoreApp } = React.use(loadPage("apps"));
    return <StoreApp key={app[1]} app={app[1]} plan={app[2]} />;
  }
  const map = MAP_ROUTE.exec(path);
  if (map) {
    const { StoreMap } = React.use(loadPage("map"));
    return <StoreMap app={map[1]} plan={map[2]} />;
  }
  const tier = TIER_ROUTE.exec(path);
  if (tier) {
    const { StoreTiers } = React.use(loadPage("tiers"));
    return <StoreTiers tier={tier[1]} />;
  }
  const region = REGION_ROUTE.exec(path);
  if (region || path === "/regions") {
    const { StoreRegion, StoreRegions } = React.use(loadPage("regions"));
    return region ? <StoreRegion key={region[1]} code={region[1]} /> : <StoreRegions />;
  }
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
        <PageBoundary key={pageSection(path) ?? "missing"}>
          <React.Suspense fallback={<Loading />}>
            <Page path={path} />
          </React.Suspense>
        </PageBoundary>
      </SiteShell>
      <UmamiAnalytics path={route} />
    </>
  );
}
