import * as React from "react";
import { Menu, Moon, Sun } from "lucide-react";
import { SITE_LOGO, SITE_TAGLINE, DEMO_MODE } from "../../shared/site";
import { appNames, staleNotice } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, showTime, useText } from "../lib/i18n";
import { DEFAULT_TIER } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { Button } from "@/components/ui/button";
import { TelegramGroup } from "@/components/telegram-group";
import { SiteNetwork } from "@/components/site-network";
import { NAV_APPS, useApps } from "../lib/app-store";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SiteSidebar } from "@/components/site-sidebar";
import { SiteSearch } from "@/components/site-search";
import { LanguageSwitch } from "@/components/language-switch";
import { usePreference } from "../lib/use-preference";
import "./site-layout.css";

const zh = {
  demo: "演示模式：本地运行，价格是仓库内置的 App Store 示例快照，不是当前价格；是否过期按快照采集时间判断。",
  expand: "展开导航",
  collapse: "收起导航",
  theme: "切换明暗主题",
  updating: "正在更新价格数据",
  nav: "网站导航",
  tiers: "同档对比",
  regions: "按地区",
  guide: "购买教程",
  changes: "价格动态",
  map: "价格地图",
  health: "数据健康",
  about: "数据说明",
  developers: "开放数据",
  disclaimer: (apps: string) =>
    `价格来自各地区 App Store 公开页面，按采集时汇率折算，仅供比较。能否购买取决于 Apple 账户地区与付款方式，实际金额以 App Store 结账页面为准。${apps} 是各自公司的商标，本站与它们无关联。`,
  meta: (regions: number, at: string) => `收录 ${regions} 个地区 · App Store 价格采集于 ${at}`,
};
const en: typeof zh = {
  demo: "Demo mode: running locally with sample App Store prices bundled in the repository, not current prices; freshness is judged as of the snapshot's collection time.",
  expand: "Expand navigation",
  collapse: "Collapse navigation",
  theme: "Toggle light and dark theme",
  updating: "Updating price data",
  nav: "Site navigation",
  tiers: "Same-tier comparison",
  regions: "By region",
  guide: "How to buy",
  changes: "Price changes",
  map: "Price map",
  health: "Data health",
  about: "About the data",
  developers: "Open data",
  disclaimer: (apps: string) =>
    `Prices come from public App Store pages in each region and are converted at the exchange rate of the collection, for comparison only. Whether you can buy depends on your Apple Account's region and payment method; the App Store checkout shows the actual amount. ${apps} are trademarks of their respective companies; this site is not affiliated with them.`,
  meta: (regions: number, at: string) => `${regions} regions · App Store prices collected ${at}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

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
  const t = useText(TEXT);
  const apps = useApps();
  const section = path.split("/")[1] ?? "";
  const stale = apps.data && staleNotice(apps.data, path, LANG);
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
          {t.demo}
        </div>
      )}
      <header className="site-topbar">
        <div className="site-topbar-brand">
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed === "closed" ? t.expand : t.collapse}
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
          <LanguageSwitch path={path} compact />
          <TelegramGroup />
          <Button variant="ghost" size="icon" aria-label={t.theme} onClick={onTheme}>
            {dark ? <Sun /> : <Moon />}
          </Button>
        </div>
        {apps.loading && apps.data && (
          <div className="query-route-progress" role="progressbar" aria-label={t.updating} />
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
            {stale && (
              <p role="status" className="stale-notice">
                {stale}
              </p>
            )}
            <div className="route-content">{children}</div>
          </main>
          <footer className="page-shell catalog-footer">
            <SiteNetwork />
            <div className="catalog-footer-bottom">
              <Link href="/" className="footer-brand">
                <img src={SITE_LOGO} width={100} height={64} alt="" />
                <span className="brand-wordmark">{SITE_NAME}</span>
              </Link>
              <nav aria-label={t.nav}>
                {NAV_APPS.map((app) => (
                  <Link key={app.id} href={`/apps/${app.id}`}>
                    {app.name}
                  </Link>
                ))}
                <Link href={`/tiers/${DEFAULT_TIER}`}>{t.tiers}</Link>
                <Link href="/regions">{t.regions}</Link>
                <Link href="/guide">{t.guide}</Link>
                <Link href="/map">{t.map}</Link>
                <Link href="/changes">{t.changes}</Link>
                <Link href="/data-health">{t.health}</Link>
                <Link href="/about">{t.about}</Link>
                <Link href="/developers">{t.developers}</Link>
                <LanguageSwitch path={path} />
              </nav>
            </div>
            <p>{t.disclaimer(appNames(LANG))}</p>
            {apps.data && (
              <p className="catalog-footer-meta">
                {t.meta(apps.data.regions, showTime(apps.data.collected_at))}
              </p>
            )}
          </footer>
        </div>
      </div>
    </>
  );
}
