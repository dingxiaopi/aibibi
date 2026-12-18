import * as React from "react";
import { Menu, Moon, Sun } from "lucide-react";
import { SITE_LOGO, SITE_NAME, SITE_TAGLINE, DEMO_MODE } from "../../shared/site";
import { APP_NAMES, beijingTime } from "../../shared/app-store-meta";
import { DEFAULT_TIER } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { Button } from "@/components/ui/button";
import { TelegramGroup } from "@/components/telegram-group";
import { SiteNetwork } from "@/components/site-network";
import { NAV_APPS, useApps } from "../lib/app-store";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SiteSidebar } from "@/components/site-sidebar";
import { SiteSearch } from "@/components/site-search";
import { usePreference } from "@/components/region-picker";
import "./site-layout.css";

/** Site frame: top bar (brand, search, actions), left navigation and the page. */
export function SiteShell({
  children,
  path,
  dark,
  onTheme,
}: {
  children: React.ReactNode;
  path: string;
  dark: boolean;
  onTheme: () => void;
}) {
  const apps = useApps();
  const section = path.split("/")[1] ?? "";
  const [collapsed, setCollapsed] = usePreference("bijia-sidebar", "open");
  const [drawer, setDrawer] = React.useState(false);
  // Wide screens collapse the sidebar in place; narrow screens open it as a drawer.
  const toggle = () =>
    matchMedia("(min-width: 1024px)").matches
      ? setCollapsed(collapsed === "closed" ? "open" : "closed")
      : setDrawer(true);
  return (
    <>
      {DEMO_MODE && (
        <div role="status" className="demo-notice">
          演示模式：本地运行，价格来自仓库内置的 App Store 快照。
        </div>
      )}
      <header className="site-topbar">
        <div className="site-topbar-brand">
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed === "closed" ? "展开导航" : "收起导航"}
            aria-expanded={drawer || collapsed !== "closed"}
            onClick={toggle}
          >
            <Menu />
          </Button>
          <Link href="/" className="catalog-logo">
            <img className="brand-mark" src={SITE_LOGO} width={100} height={64} alt="" />
            <b className="brand-wordmark">{SITE_NAME}</b>
          </Link>
        </div>
        <SiteSearch />
        <div className="site-topbar-actions">
          <TelegramGroup />
          <Button variant="ghost" size="icon" aria-label="切换明暗主题" onClick={onTheme}>
            {dark ? <Sun /> : <Moon />}
          </Button>
        </div>
        {apps.loading && apps.data && (
          <div className="query-route-progress" role="progressbar" aria-label="正在更新价格数据" />
        )}
      </header>
      <Dialog open={drawer} onOpenChange={setDrawer}>
        <DialogContent
          className="site-drawer top-0 left-0 h-dvh w-[min(300px,86vw)] max-w-none translate-x-0 translate-y-0 content-start gap-2 overflow-y-auto rounded-none px-3 py-4 sm:max-w-none"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogTitle className="site-drawer-title">
            <img className="brand-mark" src={SITE_LOGO} width={100} height={64} alt="" />
            <span className="brand-wordmark">{SITE_NAME}</span>
          </DialogTitle>
          <DialogDescription className="sr-only">{SITE_TAGLINE}</DialogDescription>
          <SiteSidebar path={path} apps={apps.data} onNavigate={() => setDrawer(false)} />
        </DialogContent>
      </Dialog>
      <div className="site-body" data-sidebar={collapsed}>
        <aside className="site-sidebar">
          <SiteSidebar path={path} apps={apps.data} />
        </aside>
        <div className="site-content">
          <main className="page-shell catalog-main" data-section={section || "home"}>
            <div className="route-content">{children}</div>
          </main>
          <footer className="page-shell catalog-footer">
            <SiteNetwork />
            <div className="catalog-footer-bottom">
              <Link href="/" className="footer-brand">
                <img src={SITE_LOGO} width={100} height={64} alt="" />
                <span className="brand-wordmark">{SITE_NAME}</span>
              </Link>
              <nav aria-label="网站导航">
                {NAV_APPS.map((app) => (
                  <Link key={app.id} href={`/apps/${app.id}`}>
                    {app.name}
                  </Link>
                ))}
                <Link href={`/tiers/${DEFAULT_TIER}`}>同档对比</Link>
                <Link href="/regions">按地区</Link>
                <Link href="/changes">价格动态</Link>
                <Link href="/data-health">数据健康</Link>
                <Link href="/about">数据说明</Link>
                <Link href="/developers">开放数据</Link>
              </nav>
            </div>
            <p>
              价格来自各地区 App Store 公开页面，按采集时汇率折算，仅供比较。能否购买取决于 Apple
              账户地区与付款方式，实际金额以 App Store 结账页面为准。{APP_NAMES}
              是各自公司的商标，本站与它们无关联。
            </p>
            {apps.data && (
              <p className="catalog-footer-meta">
                收录 {apps.data.regions} 个地区 · App Store 价格采集于 {beijingTime(apps.data.collected_at)}
              </p>
            )}
          </footer>
        </div>
      </div>
    </>
  );
}
