import { RegionPicker } from "@/components/region-picker";
import { usePreference } from "../lib/use-preference";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import * as React from "react";
import { ArrowRight, Layers, LayoutGrid, List, History } from "lucide-react";
import type { ChangesResponse } from "../../shared/price-history";
import { useApi } from "../lib/use-api";
import { markSeen, readSeen, unseenChanges } from "../lib/seen-changes";
import { AREAS } from "../../shared/app-prices";
import { homeMeta, tierLabel, tierSummary } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, LIST_SEP, showPlan as planName, showTime, useText } from "../lib/i18n";
import { AREA_LABELS } from "@/components/region-picker";
import { TIERS, TIER_PLANS } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, converted } from "@/components/app-prices";
import { REASON_NAMES, APP_BRAND, useApps, useCurrency, usePageMeta, useRegionDetail, useRegions } from "../lib/app-store";
import { HomeVerdict, WorthBadge } from "@/components/verdict";
import { savedText, verdict } from "../../shared/verdict";
import "./app-store.css";

const zh = {
  loading: "正在读取价格…",
  title: "AI 订阅，哪个区最便宜？",
  intro: (apps: number, regions: number, days: number) =>
    `对比 ${apps} 款 AI 应用在 ${regions} 个地区的 App Store 标价，仅展示近 ${days} 天的有效价格。`,
  newChanges: (n: number, cuts: number, rises: number) =>
    `你上次看过之后有 ${n} 次调价（${[cuts && `${cuts} 次降价`, rises && `${rises} 次涨价`].filter(Boolean).join("、")}）`,
  layout: "首页布局",
  cards: "卡片视图",
  list: "列表视图",
  lowest: (region: string) => `全球最低 · ${region}`,
  exclTax: " · 不含税",
  listPrice: (region: string) => `${region}标价`,
  noPrice: "暂无可比价格",
  noFeatured: "主推套餐暂无可比较价格。",
  outdated: (days: number, at: string) => `价格超过 ${days} 天没有更新，暂停排行。最后看到：${at}。`,
  priced: (n: number) => `${n} 个地区有价格`,
  unavailable: (names: string) => ` · ${names}未上架`,
  allPlans: "全部套餐",
  ranking: "全球排行",
  tiers: "同档横向对比",
  tiersCaption: "把各家同一档位的套餐放在同一个地区并排比，再看每个套餐哪个区最便宜。",
  compare: "并排比较",
  regions: "按地区查看",
  regionsCaption: "看看你的 Apple 账户所在地区，每个应用各要多少钱。",
};
const en: typeof zh = {
  loading: "Loading prices…",
  title: "Where is your AI subscription cheapest?",
  intro: (apps: number, regions: number, days: number) =>
    `App Store list prices of ${apps} AI apps in ${regions} regions, showing only valid prices from the last ${days} days.`,
  newChanges: (n: number, cuts: number, rises: number) =>
    `${n} price ${n === 1 ? "change" : "changes"} since you last looked (${[cuts && `${cuts} down`, rises && `${rises} up`].filter(Boolean).join(", ")})`,
  layout: "Home layout",
  cards: "Card view",
  list: "List view",
  lowest: (region: string) => `Lowest worldwide · ${region}`,
  exclTax: " · excl. tax",
  listPrice: (region: string) => `${region} list price`,
  noPrice: "No comparable price",
  noFeatured: "The featured plan has no comparable price yet.",
  outdated: (days: number, at: string) => `Not updated for more than ${days} days, so not ranked. Last observed: ${at}.`,
  priced: (n: number) => `${n} regions with a price`,
  unavailable: (names: string) => ` · not offered in ${names}`,
  allPlans: "All plans",
  ranking: "Global ranking",
  tiers: "Same-tier comparison",
  tiersCaption: "Put every app's plan of the same tier side by side in one region, then see where each plan is cheapest.",
  compare: "Compare",
  regions: "Browse by region",
  regionsCaption: "See what each app costs in the region of your Apple Account.",
};
const TEXT: Dict<typeof zh> = { zh, en };

/** For returning readers: price changes recorded since they last looked. Nothing on a first visit. */
function NewChanges() {
  const t = useText(TEXT);
  const { data } = useApi<ChangesResponse>("/api/changes");
  const [seen] = React.useState(readSeen);
  React.useEffect(() => {
    // A first visit sets the starting point; later ones are marked on the changes page.
    if (data && !seen) markSeen(data.changes, data.since);
  }, [data, seen]);
  const fresh = unseenChanges(data?.changes ?? [], seen);
  if (!fresh.length) return null;
  const cuts = fresh.filter((c) => c.pct < 0).length;
  return (
    <p className="new-changes">
      <History size={15} aria-hidden="true" />
      <Link href="/changes">{t.newChanges(fresh.length, cuts, fresh.length - cuts)}</Link>
    </p>
  );
}

export function StoreHome() {
  const t = useText(TEXT);
  const { data, error, retry } = useApps();
  const regions = useRegions();
  const [currency, setCurrency] = useCurrency();
  const [code, setCode] = usePreference("bijia-region", "us");
  const [layout, setLayout] = usePreference("bijia-layout", "cards");
  const base = useRegionDetail(code);
  const options = regions.data?.regions ?? [];
  const region = options.find((r) => r.code === code) ?? options.find((r) => r.code === "us") ?? options[0];
  usePageMeta(homeMeta(data, LANG));
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );
  return (
    <>
      <div className="catalog-page-title store-hero">
        <h1>{t.title}</h1>
        <p>{t.intro(data.apps.length, data.regions, data.stale_days)}</p>
      </div>
      <NewChanges />
      <div className="store-toolbar home-controls">
        {region && <RegionPicker regions={options} code={region.code} onChange={setCode} />}
        <CurrencyToggle value={currency} onChange={setCurrency} />
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={layout}
          onValueChange={setLayout}
          aria-label={t.layout}
        >
          <ToggleGroupItem value="cards" aria-label={t.cards} title={t.cards}>
            <LayoutGrid size={15} />
          </ToggleGroupItem>
          <ToggleGroupItem value="list" aria-label={t.list} title={t.list}>
            <List size={16} />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <HomeVerdict data={data} currency={currency} base={code === "us" ? null : base.data} />
      <div className="store-apps" data-layout={layout}>
        {data.apps.map((app) => {
          const board = app.featured;
          const lowest = board?.lowest;
          const own = board?.prices.find((r) => r.code === (region?.code ?? code));
          const missing = board?.excluded.find((r) => r.code === (region?.code ?? code));
          const worth = board ? verdict(own, lowest, board.plan.period) : null;
          return (
            <article className="store-app-card" key={app.id}>
              <header>
                <BrandIcon category={APP_BRAND[app.id]} size={28} />
                <div>
                  <h2>
                    <Link href={`/apps/${app.id}`}>{app.name}</Link>
                  </h2>
                  <small>{app.provider}</small>
                </div>
              </header>
              {board && lowest ? (
                <Link className="store-app-headline" href={`/apps/${app.id}/${board.plan.id}`}>
                  <span className="offer-label">{planName(board.plan)}</span>
                  <div>
                    <span>{t.lowest(lowest.name)}</span>
                    <strong>{converted(lowest, currency)}</strong>
                    <small>
                      {lowest.display_price}
                      {lowest.tax && t.exclTax}
                    </small>
                  </div>
                  <div>
                    <span>{t.listPrice(own?.name ?? missing?.name ?? region?.name ?? "")}</span>
                    <strong>{own ? converted(own, currency) : "—"}</strong>
                    <small>
                      {own
                        ? own.display_price + (own.tax ? t.exclTax : "")
                        : missing
                          ? REASON_NAMES[missing.reason]
                          : t.noPrice}
                    </small>
                  </div>
                  {worth && (
                    <span className="card-verdict">
                      <WorthBadge worth={worth.worth} />
                      {worth.worth !== "none" && (
                        <span>
                          {savedText(worth, board.plan.period, currency, LANG)} · {worth.pct}%
                        </span>
                      )}
                    </span>
                  )}
                </Link>
              ) : (
                <p className="store-empty">
                  {app.observed_at && app.plans.every((p) => !p.lowest)
                    ? t.outdated(data.stale_days, showTime(app.observed_at))
                    : t.noFeatured}
                </p>
              )}
              <ul className="store-app-plans">
                {app.plans.map((plan) => (
                  <li key={plan.id}>
                    <Link href={`/apps/${app.id}/${plan.id}`}>
                      <span>{planName(plan)}</span>
                      {plan.lowest ? (
                        <>
                          <small>{plan.lowest.name}</small>
                          <b>{converted(plan.lowest, currency)}</b>
                        </>
                      ) : (
                        <small>{t.noPrice}</small>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              <footer>
                <span>
                  {board ? t.priced(board.prices.length) : ""}
                  {app.unavailable.length > 0 && t.unavailable(app.unavailable.map((r) => r.name).join(LIST_SEP))}
                </span>
                <Link href={`/apps/${app.id}`}>
                  {layout === "list" ? t.allPlans : t.ranking} <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </footer>
            </article>
          );
        })}
      </div>
      <section className="store-section">
        <h2>{t.tiers}</h2>
        <p className="store-caption">{t.tiersCaption}</p>
        <div className="tier-entry">
          {TIERS.map((tier) => {
            const plans = TIER_PLANS.filter((p) => p.tier === tier.id);
            const names = data.apps
              .flatMap((app) =>
                app.plans.filter((p) => p.period === "month" && plans.some((t) => t.app === app.id && t.plan === p.id)),
              )
              .map((p) => p.label);
            return (
              <Link key={tier.id} href={`/tiers/${tier.id}`}>
                <b>
                  <Layers size={16} aria-hidden="true" />
                  {tierLabel(tier, LANG)}
                </b>
                <small>{names.length ? names.join(" · ") : tierSummary(tier, LANG)}</small>
                <span>
                  {t.compare} <ArrowRight size={13} aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      {regions.data && (
        <section className="store-section">
          <h2>{t.regions}</h2>
          <p className="store-caption">{t.regionsCaption}</p>
          <div className="store-area-grid">
            {AREAS.map((area) => {
              const items = regions.data!.regions.filter((r) => r.area === area);
              if (!items.length) return null;
              return (
                <div key={area}>
                  <h3>{AREA_LABELS[area]}</h3>
                  <div className="store-chips">
                    {items.map((r) => (
                      <Link
                        key={r.code}
                        href={`/regions/${r.code}`}
                        data-empty={r.plans === 0 || undefined}
                      >
                        {r.name}
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
