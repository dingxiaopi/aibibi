import { Activity, Globe2, Info, LayoutGrid } from "lucide-react";
import type { AppsResponse } from "../../shared/app-prices";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { APP_BRAND, NAV_APPS } from "../lib/app-store";

const BROWSE = [
  { href: "/", label: "全部应用", Icon: LayoutGrid },
  { href: "/changes", label: "价格动态", Icon: Activity },
  { href: "/regions", label: "按地区", Icon: Globe2 },
  { href: "/about", label: "数据说明", Icon: Info },
];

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
  const current = (href: string) => {
    const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
    return active ? ("page" as const) : undefined;
  };
  // Config order from the API once loaded; the static list keeps the sidebar stable before that.
  const list =
    apps?.apps.map((a) => ({ id: a.id, name: a.name, plans: a.plans.length })) ??
    NAV_APPS.map((a) => ({ ...a, plans: null as number | null }));
  return (
    <nav className="site-sidebar-nav" aria-label="主导航">
      <ul>
        {BROWSE.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link href={href} aria-current={current(href)} onClick={onNavigate}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <h2>AI 应用</h2>
      <ul>
        {list.map((app) => (
          <li key={app.id}>
            <Link href={`/apps/${app.id}`} aria-current={current(`/apps/${app.id}`)} onClick={onNavigate}>
              <BrandIcon category={APP_BRAND[app.id]} size={18} />
              <span>{app.name}</span>
              {app.plans !== null && <small title={`${app.plans} 个套餐`}>{app.plans}</small>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
