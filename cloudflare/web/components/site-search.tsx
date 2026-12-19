import * as React from "react";
import { FileText, Globe2, Layers, Search, Star } from "lucide-react";
import { planName } from "../../shared/app-store-meta";
import { TIERS, tierOf } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_BRAND, useApps, useRegions } from "../lib/app-store";
import { navigate } from "../lib/navigation";
import { trackEvent } from "@/components/umami";
import { MY_REGIONS_SEARCH, mineFirst, openMyRegions, useMyRegions } from "../lib/my-regions";

type Kind = "app" | "tier" | "plan" | "region" | "page";
/** `action` runs instead of following `href` (e.g. opening the "my regions" dialog). */
type Result = { href: string; title: string; detail: string; kind: Kind; icon?: string; action?: () => void };
const LIMIT = 6;
const KIND_NAMES: Record<Kind, string> = { app: "应用", tier: "同档对比", plan: "套餐", region: "地区", page: "页面" };
/** Group headings before anything is typed, when every app and tier is listed. */
const BROWSE_NAMES: Partial<Record<Kind, string>> = { app: "全部应用", tier: "同档对比" };

/** Top bar search box; opens a quick finder for apps, tiers, plans and regions. "/" or Ctrl/⌘+K opens it. */
export function SiteSearch() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (
        (event.key === "/" && !typing) ||
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button type="button" className="site-search-trigger" onClick={() => setOpen(true)} aria-label="搜索">
        <Search size={16} aria-hidden="true" />
        <span>搜索应用、档位、套餐或地区…</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="site-search-dialog top-[12vh] max-w-[min(600px,calc(100%-2rem))] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[600px]"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">搜索</DialogTitle>
          <DialogDescription className="sr-only">
            输入应用、档位、套餐、地区名称或币种，回车打开第一个结果。
          </DialogDescription>
          {open && <SearchPanel onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Site pages that are found by name or topic once something is typed. */
const PAGES = [
  {
    href: "/planner",
    title: "省钱计算器",
    detail: "选几款 App 和能用的地区，算最便宜的组合",
    keywords: ["省钱", "计算", "组合", "决策", "最便宜", "planner"],
  },
  { href: "/changes", title: "价格动态", detail: "各地区订阅调价记录", keywords: ["调价", "涨价", "降价", "changes"] },
  { href: "/regions", title: "按地区", detail: "各地区 App Store 价格", keywords: ["地区", "国家", "regions"] },
  {
    href: "/map",
    title: "价格地图",
    detail: "按地区方块图看各地区相对美区的价格",
    keywords: ["地图", "方块", "美区", "map"],
  },
  {
    href: "/data-health",
    title: "数据健康",
    detail: "缺价、待核对与采集失败",
    keywords: ["缺价", "待核对", "采集", "失败", "健康", "health"],
  },
  { href: "/about", title: "数据说明", detail: "数据来源与折算方法", keywords: ["汇率", "来源", "说明", "about"] },
  {
    href: "/developers",
    title: "开放数据",
    detail: "只读 API、CSV 下载与嵌入价格表",
    keywords: ["API", "接口", "CSV", "下载", "嵌入", "iframe", "开发者", "developers"],
  },
];

/** Tier label of one plan ("主力档"), or "" when the plan is not placed in a tier. */
function tierName(app: string, plan: string) {
  const tier = TIERS.find((t) => t.id === tierOf(app, plan));
  return tier ? `${tier.name}档` : "";
}

function SearchPanel({ onDone }: { onDone: () => void }) {
  const apps = useApps();
  const regions = useRegions();
  const { codes: mine } = useMyRegions();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const text = query.trim().toLowerCase();
  const results = React.useMemo(() => {
    const match = (...fields: string[]) => !text || fields.some((f) => f.toLowerCase().includes(text));
    const out: Result[] = [];
    for (const app of apps.data?.apps ?? [])
      if (match(app.name, app.provider, app.id))
        out.push({
          href: `/apps/${app.id}`,
          title: app.name,
          detail: app.provider,
          kind: "app",
          icon: APP_BRAND[app.id],
        });
    for (const tier of TIERS)
      if (match(`${tier.name}档`, tier.id, "同档对比", "档位"))
        out.push({
          href: `/tiers/${tier.id}`,
          title: `${tier.name}档横向对比`,
          detail: "同一地区各家并排比价",
          kind: "tier",
        });
    if (text) {
      const plans: Result[] = [];
      for (const app of apps.data?.apps ?? [])
        for (const plan of app.plans)
          if (match(planName(plan), plan.label, app.name, tierName(app.id, plan.id)))
            plans.push({
              href: `/apps/${app.id}/${plan.id}`,
              title: planName(plan),
              detail: plan.lowest ? `最低 ${plan.lowest.name} ${plan.lowest.display_price}` : "暂无可比价格",
              kind: "plan",
              icon: APP_BRAND[app.id],
            });
      out.push(...plans.slice(0, LIMIT));
      out.push(
        ...mineFirst(regions.data?.regions ?? [], mine)
          .filter((r) => match(r.name, r.code, r.currency))
          .slice(0, LIMIT)
          .map((r) => ({
            href: `/regions/${r.code}`,
            title: r.name,
            detail: mine.includes(r.code) ? `我的地区 · ${r.currency}` : r.currency,
            kind: "region" as const,
          })),
      );
      if (match(...MY_REGIONS_SEARCH))
        out.push({
          href: "/regions",
          title: "我的地区",
          detail: mine.length ? `已收藏 ${mine.length} 个地区` : "收藏你有账号的地区",
          kind: "page",
          action: openMyRegions,
        });
      for (const page of PAGES)
        if (match(page.title, ...page.keywords))
          out.push({ href: page.href, title: page.title, detail: page.detail, kind: "page" });
    }
    return out;
  }, [apps.data, regions.data, text, mine]);
  const go = (result: Result | undefined) => {
    if (!result) return;
    trackEvent("site_search", { kind: result.kind });
    onDone();
    if (result.action) result.action();
    else navigate(result.href);
  };
  let last = "";
  return (
    <div className="site-search-panel">
      <label className="site-search-input">
        <Search size={16} aria-hidden="true" />
        <Input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((i) => (results.length ? (i + step + results.length) % results.length : 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(results[active]);
            }
          }}
          placeholder="ChatGPT、主力档、土耳其、TRY…"
          aria-label="搜索应用、档位、套餐或地区"
          aria-controls="site-search-results"
          aria-activedescendant={results[active] ? `site-search-${active}` : undefined}
        />
      </label>
      <ul id="site-search-results" role="listbox" aria-label="搜索结果">
        {results.map((r, i) => {
          const heading = r.kind !== last ? KIND_NAMES[r.kind] : null;
          last = r.kind;
          return (
            <React.Fragment key={`${r.kind}:${r.href}:${r.title}`}>
              {heading && (
                <li role="presentation" className="site-search-group">
                  {text ? heading : BROWSE_NAMES[r.kind]}
                </li>
              )}
              <li id={`site-search-${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={r.href}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(i)}
                  onClick={(event) => {
                    trackEvent("site_search", { kind: r.kind });
                    onDone();
                    if (r.action) {
                      event.preventDefault();
                      r.action();
                    }
                  }}
                >
                  {r.icon ? (
                    <BrandIcon category={r.icon} size={18} />
                  ) : r.action ? (
                    <Star size={18} aria-hidden="true" data-filled />
                  ) : r.kind === "tier" ? (
                    <Layers size={18} aria-hidden="true" />
                  ) : r.kind === "region" ? (
                    <Globe2 size={18} aria-hidden="true" />
                  ) : r.kind === "page" ? (
                    <FileText size={18} aria-hidden="true" />
                  ) : (
                    <Layers size={18} aria-hidden="true" />
                  )}
                  <span>{r.title}</span>
                  <small>{r.detail}</small>
                </Link>
              </li>
            </React.Fragment>
          );
        })}
        {text && !results.length && (
          <li role="presentation" className="site-search-empty">
            {apps.data && regions.data ? "没有找到匹配的应用、档位、套餐、地区或页面。" : "正在读取…"}
          </li>
        )}
      </ul>
    </div>
  );
}
