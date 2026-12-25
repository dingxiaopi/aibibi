import * as React from "react";
import { FileText, Globe2, Layers, Search } from "lucide-react";
import { tierLabel } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, showPlan as planName, useText } from "../lib/i18n";
import { APP_ALIASES, misspelt } from "../../shared/search-words";
import { matchRegion, matchText, nameMatches, searchWords } from "../../shared/text-match";
import { TIERS, tierOf } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_BRAND, REASON_NAMES, useApps, useRegions } from "../lib/app-store";
import { navigate } from "../lib/navigation";
import { trackEvent } from "@/components/umami";

type Kind = "app" | "tier" | "plan" | "region" | "page";
type Result = { href: string; title: string; detail: string; kind: Kind; icon?: string };
const LIMIT = 6;
const zh = {
  kinds: { app: "应用", tier: "同档对比", plan: "套餐", region: "地区", page: "页面" } as Record<Kind, string>,
  /** Group headings before anything is typed, when every app and tier is listed. */
  browse: { app: "全部应用", tier: "同档对比" } as Partial<Record<Kind, string>>,
  search: "搜索",
  trigger: "搜索应用、档位、套餐或地区…",
  help: "输入应用、档位、套餐、地区名称或币种，回车打开第一个结果。",
  tierWords: ["同档对比", "档位"],
  tierTitle: (tier: string) => `${tier}横向对比`,
  tierDetail: "同一地区各家并排比价",
  lowest: (region: string, price: string) => `最低 ${region} ${price}`,
  noPrice: "暂无可比价格",
  placeholder: "ChatGPT、主力档、土耳其、TRY…",
  inputLabel: "搜索应用、档位、套餐或地区",
  results: "搜索结果",
  none: "没有找到匹配的应用、档位、套餐、地区或页面。",
  loading: "正在读取…",
};
const en: typeof zh = {
  kinds: { app: "Apps", tier: "Same-tier comparison", plan: "Plans", region: "Regions", page: "Pages" },
  browse: { app: "All apps", tier: "Same-tier comparison" },
  search: "Search",
  trigger: "Search apps, tiers, plans or regions…",
  help: "Type an app, tier, plan, region or currency; press Enter to open the first result.",
  tierWords: ["same-tier comparison", "tier"],
  tierTitle: (tier: string) => `${tier} side by side`,
  tierDetail: "Every app side by side in one region",
  lowest: (region: string, price: string) => `Lowest: ${region} ${price}`,
  noPrice: "No comparable price",
  placeholder: "ChatGPT, standard tier, Turkey, TRY…",
  inputLabel: "Search apps, tiers, plans or regions",
  results: "Search results",
  none: "No app, tier, plan, region or page matches.",
  loading: "Loading…",
};
const TEXT: Dict<typeof zh> = { zh, en };

/** Top bar search box; opens a quick finder for apps, tiers, plans and regions. "/" or Ctrl/⌘+K opens it. */
export function SiteSearch() {
  const t = useText(TEXT);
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
      <button type="button" className="site-search-trigger" onClick={() => setOpen(true)} aria-label={t.search}>
        <Search size={16} aria-hidden="true" />
        <span>{t.trigger}</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="site-search-dialog top-[12vh] max-w-[min(600px,calc(100%-2rem))] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[600px]"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{t.search}</DialogTitle>
          <DialogDescription className="sr-only">{t.help}</DialogDescription>
          {open && <SearchPanel onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Site pages that are found by name or topic once something is typed. */
const PAGES_I18N: Dict<{ href: string; title: string; detail: string; keywords: string[] }[]> = {
  zh: [
    {
      href: "/planner",
      title: "省钱计算器",
      detail: "选几款 App 和能用的地区，算最便宜的组合",
      keywords: ["省钱", "计算", "组合", "决策", "最便宜", "一个账户", "溢价", "汇损", "planner"],
    },
    { href: "/changes", title: "价格动态", detail: "各地区订阅调价记录", keywords: ["调价", "涨价", "降价", "提醒", "订阅", "RSS", "changes"] },
    { href: "/regions", title: "按地区", detail: "各地区 App Store 价格", keywords: ["地区", "国家", "regions"] },
    { href: "/guide", title: "购买教程", detail: "跨区订阅需要的账户、付款方式与礼品卡", keywords: ["教程", "怎么买", "购买", "礼品卡", "付款", "支付", "账户", "Apple ID", "换区", "guide"] },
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
  ],
  en: [
    {
      href: "/planner",
      title: "Savings planner",
      detail: "Pick apps and the regions you can use; find the cheapest set",
      keywords: ["save", "calculator", "cheapest", "combination", "one account", "premium", "planner"],
    },
    { href: "/changes", title: "Price changes", detail: "Recorded subscription price changes", keywords: ["price change", "increase", "cut", "alert", "RSS", "feed", "changes"] },
    { href: "/regions", title: "By region", detail: "App Store prices in each region", keywords: ["region", "country", "regions"] },
    { href: "/guide", title: "How to buy", detail: "Account, payment methods and gift cards for another region", keywords: ["guide", "how to", "buy", "gift card", "payment", "account", "Apple ID", "change region"] },
    {
      href: "/map",
      title: "Price map",
      detail: "A tile map of prices against the US",
      keywords: ["map", "tiles", "us", "versus"],
    },
    {
      href: "/data-health",
      title: "Data health",
      detail: "Missing, unverified and failed prices",
      keywords: ["missing", "review", "collection", "failed", "health"],
    },
    { href: "/about", title: "About the data", detail: "Sources and conversions", keywords: ["exchange rate", "source", "about", "tax"] },
    {
      href: "/developers",
      title: "Open data",
      detail: "Read-only API, CSV downloads and embeddable tables",
      keywords: ["API", "CSV", "download", "embed", "iframe", "developers"],
    },
  ],
};
const PAGES = PAGES_I18N[LANG];

/** Tier label of one plan ("主力档", "Standard tier"), or "" when the plan is not placed in a tier. */
function tierName(app: string, plan: string) {
  const tier = TIERS.find((t) => t.id === tierOf(app, plan));
  return tier ? tierLabel(tier, LANG) : "";
}

function SearchPanel({ onDone }: { onDone: () => void }) {
  const t = useText(TEXT);
  const apps = useApps();
  const regions = useRegions();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const text = query.trim().toLowerCase();
  const results = React.useMemo(() => {
    const match = (...fields: string[]) => matchText(text, ...fields);
    const out: Result[] = [];
    // "chatgtp" finds ChatGPT, but only when nothing is spelled that way.
    const words = searchWords(text);
    const list = apps.data?.apps ?? [];
    const aliases = (id: string) => APP_ALIASES[id] ?? [];
    const exact = (app: (typeof list)[number]) => match(app.name, app.provider, app.id, ...aliases(app.id));
    const guess =
      words.length === 1 && !list.some((app) => exact(app) || app.plans.some((p) => match(p.label)))
        ? new Set(list.filter((app) => [app.id, ...app.name.split(" ")].some((n) => misspelt(words[0], n))).map((a) => a.id))
        : new Set<string>();
    for (const app of list)
      if (exact(app) || guess.has(app.id))
        out.push({
          href: `/apps/${app.id}`,
          title: app.name,
          detail: app.provider,
          kind: "app",
          icon: APP_BRAND[app.id],
        });
    for (const tier of TIERS)
      // Whole words, so the currency "TRY" does not find the "entry" tier.
      if (words.every((w) => [tierLabel(tier, LANG), tier.id, ...t.tierWords].some((n) => nameMatches(n.toLowerCase(), w))))
        out.push({
          href: `/tiers/${tier.id}`,
          title: t.tierTitle(tierLabel(tier, LANG)),
          detail: t.tierDetail,
          kind: "tier",
        });
    if (text) {
      const plans: Result[] = [];
      for (const app of apps.data?.apps ?? [])
        for (const plan of app.plans)
          if (match(planName(plan), plan.label, app.name, app.provider, tierName(app.id, plan.id), ...aliases(app.id)))
            plans.push({
              href: `/apps/${app.id}/${plan.id}`,
              title: planName(plan),
              detail: plan.lowest ? t.lowest(plan.lowest.name, plan.lowest.display_price) : t.noPrice,
              kind: "plan",
              icon: APP_BRAND[app.id],
            });
      out.push(...plans.slice(0, LIMIT));
      out.push(
        ...(regions.data?.regions ?? [])
          .filter((r) => matchRegion(text, r))
          .slice(0, LIMIT)
          .map((r) => ({
            href: `/regions/${r.code}`,
            title: r.name,
            detail: r.currency,
            kind: "region" as const,
          })),
      );
      // An app and a region together ("ChatGPT 土耳其"): that region's page, with the app's featured price.
      const pairs: Result[] = [];
      for (const region of words.length > 1 ? (regions.data?.regions ?? []) : []) {
        const rest = words.filter((word) => !matchRegion(word, region));
        if (!rest.length || rest.length === words.length) continue;
        for (const app of apps.data?.apps ?? []) {
          if (!matchText(rest.join(" "), app.name, app.provider, app.id, ...aliases(app.id))) continue;
          const board = app.featured;
          const price = board?.prices.find((p) => p.code === region.code);
          const reason = board?.excluded.find((e) => e.code === region.code)?.reason;
          pairs.push({
            href: `/regions/${region.code}`,
            title: `${app.name} · ${region.name}`,
            detail: board && price ? `${planName(board.plan)} ${price.display_price}` : reason ? REASON_NAMES[reason] : t.noPrice,
            kind: "region",
            icon: APP_BRAND[app.id],
          });
        }
      }
      out.push(...pairs.slice(0, LIMIT));
      for (const page of PAGES)
        if (match(page.title, ...page.keywords))
          out.push({ href: page.href, title: page.title, detail: page.detail, kind: "page" });
    }
    return out;
  }, [apps.data, regions.data, text, t]);
  const go = (result: Result | undefined) => {
    if (!result) return;
    trackEvent("site_search", { kind: result.kind });
    onDone();
    navigate(result.href);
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
          placeholder={t.placeholder}
          aria-label={t.inputLabel}
          aria-controls="site-search-results"
          aria-activedescendant={results[active] ? `site-search-${active}` : undefined}
        />
      </label>
      <ul id="site-search-results" role="listbox" aria-label={t.results}>
        {results.map((r, i) => {
          const heading = r.kind !== last ? t.kinds[r.kind] : null;
          last = r.kind;
          return (
            <React.Fragment key={`${r.kind}:${r.href}:${r.title}`}>
              {heading && (
                <li role="presentation" className="site-search-group">
                  {text ? heading : t.browse[r.kind]}
                </li>
              )}
              <li id={`site-search-${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={r.href}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => {
                    trackEvent("site_search", { kind: r.kind });
                    onDone();
                  }}
                >
                  {r.icon ? (
                    <BrandIcon category={r.icon} size={18} />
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
            {apps.data && regions.data ? t.none : t.loading}
          </li>
        )}
      </ul>
    </div>
  );
}
