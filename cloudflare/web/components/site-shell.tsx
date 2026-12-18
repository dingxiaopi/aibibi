import * as React from "react";
import { Activity, Globe2, Info, Moon, Sun } from "lucide-react";
import { SITE_LOGO, SITE_NAME, SITE_TAGLINE, DEMO_MODE } from "../../shared/site";
import { APP_NAMES, beijingTime } from "../../shared/app-store-meta";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { Button } from "@/components/ui/button";
import { TelegramGroup } from "@/components/telegram-group";
import { SiteNetwork } from "@/components/site-network";
import { APP_BRAND, NAV_APPS, useApps } from "../lib/app-store";

/** Site frame for the App Store price pages; reads only the small /api/apps summary. */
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
  const current = (href: string) => {
    const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
    return active ? ("page" as const) : undefined;
  };
  const nav = React.useRef<HTMLElement>(null);
  // On narrow screens the nav scrolls sideways; keep the current page's item in view.
  React.useEffect(() => {
    const bar = nav.current;
    const item = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !item || bar.scrollWidth <= bar.clientWidth) return;
    const box = bar.getBoundingClientRect();
    const at = item.getBoundingClientRect();
    bar.scrollLeft += at.left - box.left - (bar.clientWidth - at.width) / 2;
  }, [path]);
  return (
    <>
      {DEMO_MODE && (
        <div role="status" className="demo-notice">
          演示模式：本地运行，价格来自仓库内置的 App Store 快照。
        </div>
      )}
      <header className="page-shell catalog-header">
        <Link href="/" className="catalog-logo">
          <img className="brand-mark" src={SITE_LOGO} width={100} height={64} alt="" />
          <div>
            <b className="brand-wordmark">{SITE_NAME}</b>
            <small>{SITE_TAGLINE}</small>
          </div>
        </Link>
        <TelegramGroup />
        <Button variant="ghost" size="icon" aria-label="切换明暗主题" onClick={onTheme}>
          {dark ? <Sun /> : <Moon />}
        </Button>
      </header>
      <div className="catalog-nav-wrap">
        {apps.loading && apps.data && (
          <div className="query-route-progress" role="progressbar" aria-label="正在更新价格数据" />
        )}
        <div className="page-shell catalog-nav-row">
          <nav ref={nav} aria-label="主导航">
            <Link href="/" aria-current={current("/")}>
              全部应用
            </Link>
            {NAV_APPS.map((app) => (
              <Link key={app.id} href={`/apps/${app.id}`} aria-current={current(`/apps/${app.id}`)}>
                <BrandIcon category={APP_BRAND[app.id]} size={17} />
                <span>{app.name}</span>
              </Link>
            ))}
            <Link href="/regions" aria-current={current("/regions")}>
              <Globe2 size={17} aria-hidden="true" />
              <span>按地区</span>
            </Link>
            <Link href="/changes" aria-current={current("/changes")}>
              <Activity size={17} aria-hidden="true" />
              <span>价格动态</span>
            </Link>
            <Link href="/about" aria-current={current("/about")}>
              <Info size={17} aria-hidden="true" />
              <span>数据说明</span>
            </Link>
          </nav>
        </div>
      </div>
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
            <Link href="/regions">按地区</Link>
            <Link href="/changes">价格动态</Link>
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
    </>
  );
}
