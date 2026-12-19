import { Activity, Braces, Calculator, Globe2, HeartPulse, Info, Layers, LayoutGrid, Map as MapIcon } from "lucide-react";
import type { AppsResponse } from "../../shared/app-prices";
import { DEFAULT_TIER } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { APP_BRAND, NAV_APPS } from "../lib/app-store";
import { MyRegionsNavItem } from "@/components/my-region-star";
import { LanguageSwitch } from "@/components/language-switch";
import type { Dict } from "../../shared/i18n";
import { useText } from "../lib/i18n";

/** `section` is the path prefix that marks the entry current, when it differs from `href`. */
const BROWSE: { href: string; section?: string; label: Dict<string>; Icon: typeof LayoutGrid }[] = [
  { href: "/", label: { zh: "全部应用", en: "All apps" }, Icon: LayoutGrid },
  { href: `/tiers/${DEFAULT_TIER}`, section: "/tiers", label: { zh: "同档对比", en: "Same-tier comparison" }, Icon: Layers },
  { href: "/planner", label: { zh: "省钱计算器", en: "Savings planner" }, Icon: Calculator },
  { href: "/changes", label: { zh: "价格动态", en: "Price changes" }, Icon: Activity },
  { href: "/regions", label: { zh: "按地区", en: "By region" }, Icon: Globe2 },
  { href: "/map", label: { zh: "价格地图", en: "Price map" }, Icon: MapIcon },
  { href: "/data-health", label: { zh: "数据健康", en: "Data health" }, Icon: HeartPulse },
  { href: "/about", label: { zh: "数据说明", en: "About the data" }, Icon: Info },
  { href: "/developers", label: { zh: "开放数据", en: "Open data" }, Icon: Braces },
];
const TEXT: Dict<{ nav: string; apps: string; plans: (n: number) => string; language: string }> = {
  zh: { nav: "主导航", apps: "AI 应用", plans: (n) => `${n} 个套餐`, language: "语言" },
  en: { nav: "Main navigation", apps: "AI apps", plans: (n) => `${n} ${n === 1 ? "plan" : "plans"}`, language: "Language" },
};

/** Left navigation: site sections, then every compared app with its number of plans. */
export function SiteSidebar({
  path,
  apps,
  onNavigate,
}: {
  path: string;
  apps: AppsResponse | null;
  /** Called after a link is followed, e.g. to close the mobile drawer. */
  onNavigate?: () => void;
}) {
  const t = useText(TEXT);
  const current = (href: string) => {
    const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
    return active ? ("page" as const) : undefined;
  };
  // Config order from the API once loaded; the static list keeps the sidebar stable before that.
  const list =
    apps?.apps.map((a) => ({ id: a.id, name: a.name, plans: a.plans.length })) ??
    NAV_APPS.map((a) => ({ ...a, plans: null as number | null }));
  return (
    <nav className="site-sidebar-nav" aria-label={t.nav}>
      <ul>
        {BROWSE.map(({ href, section, label, Icon }) => (
          <li key={href}>
            <Link href={href} aria-current={current(section ?? href)} onClick={onNavigate}>
              <Icon size={17} aria-hidden="true" />
              <span>{useText(label)}</span>
            </Link>
          </li>
        ))}
        <MyRegionsNavItem onNavigate={onNavigate} />
      </ul>
      <h2>{t.apps}</h2>
      <ul>
        {list.map((app) => (
          <li key={app.id}>
            <Link href={`/apps/${app.id}`} aria-current={current(`/apps/${app.id}`)} onClick={onNavigate}>
              <BrandIcon category={APP_BRAND[app.id]} size={18} />
              <span>{app.name}</span>
              {app.plans !== null && <small title={t.plans(app.plans)}>{app.plans}</small>}
            </Link>
          </li>
        ))}
      </ul>
      <h2>{t.language}</h2>
      <ul>
        <li>
          <LanguageSwitch path={path} />
        </li>
      </ul>
    </nav>
  );
}
