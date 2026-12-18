import * as React from "react";
import { Globe2, Layers, Search } from "lucide-react";
import { planName } from "../../shared/app-store-meta";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { APP_BRAND, useApps, useRegions } from "../lib/app-store";
import { navigate } from "../lib/navigation";
import { trackEvent } from "@/components/umami";

type Result = { href: string; title: string; detail: string; kind: "app" | "plan" | "region"; icon?: string };
const LIMIT = 6;
const KIND_NAMES = { app: "应用", plan: "套餐", region: "地区" } as const;

/** Top bar search box; opens a quick finder for apps, plans and regions. "/" or Ctrl/⌘+K opens it. */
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
        <span>搜索应用、套餐或地区…</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="site-search-dialog top-[12vh] max-w-[min(600px,calc(100%-2rem))] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[600px]"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">搜索</DialogTitle>
          <DialogDescription className="sr-only">
            输入应用、套餐、地区名称或币种，回车打开第一个结果。
          </DialogDescription>
          {open && <SearchPanel onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SearchPanel({ onDone }: { onDone: () => void }) {
  const apps = useApps();
  const regions = useRegions();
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
    if (text) {
      const plans: Result[] = [];
      for (const app of apps.data?.apps ?? [])
        for (const plan of app.plans)
          if (match(planName(plan), plan.label, app.name))
            plans.push({
              href: `/apps/${app.id}/${plan.id}`,
              title: planName(plan),
              detail: plan.lowest ? `最低 ${plan.lowest.name} ${plan.lowest.display_price}` : "暂无可比价格",
              kind: "plan",
              icon: APP_BRAND[app.id],
            });
      out.push(...plans.slice(0, LIMIT));
      out.push(
        ...(regions.data?.regions ?? [])
          .filter((r) => match(r.name, r.code, r.currency))
          .slice(0, LIMIT)
          .map((r) => ({
            href: `/regions/${r.code}`,
            title: r.name,
            detail: r.currency,
            kind: "region" as const,
          })),
      );
    }
    return out;
  }, [apps.data, regions.data, text]);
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
          placeholder="ChatGPT、Claude Pro、土耳其、TRY…"
          aria-label="搜索应用、套餐或地区"
          aria-controls="site-search-results"
          aria-activedescendant={results[active] ? `site-search-${active}` : undefined}
        />
      </label>
      <ul id="site-search-results" role="listbox" aria-label="搜索结果">
        {results.map((r, i) => {
          const heading = r.kind !== last ? KIND_NAMES[r.kind] : null;
          last = r.kind;
          return (
            <React.Fragment key={r.href}>
              {heading && (
                <li role="presentation" className="site-search-group">
                  {text ? heading : "全部应用"}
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
                  ) : r.kind === "region" ? (
                    <Globe2 size={18} aria-hidden="true" />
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
            {apps.data && regions.data ? "没有找到匹配的应用、套餐或地区。" : "正在读取…"}
          </li>
        )}
      </ul>
    </div>
  );
}
