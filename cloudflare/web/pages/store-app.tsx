import * as React from "react";
import { matchRegion } from "../../shared/text-match";
import { useQueryParam } from "../lib/use-query-param";
import { RegionPicker } from "@/components/region-picker";
import { usePreference } from "../lib/use-preference";
import { Search } from "lucide-react";
import { AREAS, type AppDetailResponse, type Area, type PlanRef } from "../../shared/app-prices";
import { PERIOD_LABELS, appMeta, selectedBoard } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, LIST_SEP, pageHref, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { AREA_LABELS } from "@/components/region-picker";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { takesGiftCard } from "../../shared/payment-methods";
import {
  CurrencyToggle,
  ExcludedRegions,
  PriceRanking,
  StoreLink,
  SummaryCards,
  converted,
} from "@/components/app-prices";
import { navigate } from "../lib/navigation";
import {
  APP_BRAND,
  useAppDetail,
  useCurrency,
  usePageMeta,
  usePriceHistory,
  type Currency,
} from "../lib/app-store";
import { ShareCardButton } from "@/components/share-card";
import { LastChange, PriceHistory } from "@/components/price-history";
import { recentChanges } from "../../shared/price-history";
import { PlanVerdict } from "@/components/verdict";
import { RealCost, YearlyPayback } from "@/components/real-cost";
import { NotFound } from "./store-not-found";
import { useNarrow } from "../lib/use-media";
import { RegionLabel, vsUsLabel } from "@/components/price-card";
import "./app-store.css";

type View = "regions" | "plans" | "history";
const VIEWS: View[] = ["regions", "history", "plans"];

const zh = {
  loading: "正在读取价格…",
  planTitle: (plan: string) => `${plan} 哪个区最便宜`,
  appTitle: (app: string) => `${app} 各地区 App Store 价格`,
  collected: (at: string) => `采集于 ${at}`,
  usPage: "美区 App Store 页面",
  view: "对比方式",
  regions: "地区对比",
  trend: "价格走势",
  plans: "套餐对比",
  unavailable: (app: string, names: string) => `${app} 在 ${names} 的 App Store 未上架。`,
  fx: (source: string, updated: string) =>
    `折算使用 ${source} 汇率（${updated}），仅作比较；App Store 标价的税费口径因地区而异，以结账页面为准。`,
  about: "数据说明",
  choosePlan: "选择套餐",
  loadingTrend: "正在读取价格走势…",
  ranking: (plan: string) => `${plan} · 全球价格排行`,
  byArea: "按洲筛选",
  all: "全部",
  search: "搜地区或币种",
  giftCard: "支持礼品卡",
  giftCardTitle: "只看 Apple 列出可用礼品卡付款的地区",
  sorted: "按折算价从低到高排列；",
  against: (region: string) => `百分比相对${region}同一套餐。`,
  noBase: "所选地区暂无可比价格。",
  noneComparable: "目前没有可比较的价格，所以没有排行。各地区的原因和最后看到的标价列在下面。",
  details: "点击折算价查看详情。 标「不含税」的地区（美国、加拿大）结账时另加税，排行按标价计算。",
  yearlyBefore: " 「比月付省」用同一地区的本币标价计算：年付 ÷（",
  yearlyAfter: " × 12），不受汇率影响。",
  matrixTitle: (app: string) => `${app} 各套餐 · 按地区对比`,
  matrixCaption: (plan: string) => `按 ${plan} 从便宜到贵排列；绿色是该套餐全球最低。空白表示该地区没有可比较的价格。`,
  collectedAt: "采集于",
  csv: "下载这个套餐的全部地区价格（CSV）",
  rss: (app: string) => `订阅 ${app} 的调价（RSS）`,
  region: "地区",
};
const en: typeof zh = {
  loading: "Loading prices…",
  planTitle: (plan: string) => `Where is ${plan} cheapest?`,
  appTitle: (app: string) => `${app} App Store prices by region`,
  collected: (at: string) => `collected ${at}`,
  usPage: "US App Store page",
  view: "View",
  regions: "By region",
  trend: "Price trend",
  plans: "By plan",
  unavailable: (app: string, names: string) => `${app} is not offered in the App Store in ${names}.`,
  fx: (source: string, updated: string) =>
    `Conversions use ${source} exchange rates (${updated}), for comparison only; whether App Store prices include tax depends on the region, and the checkout shows the final amount. `,
  about: "About the data",
  choosePlan: "Choose a plan",
  loadingTrend: "Loading the price trend…",
  ranking: (plan: string) => `${plan} · global price ranking`,
  byArea: "Filter by continent",
  all: "All",
  search: "Search regions or currencies",
  giftCard: "Gift cards",
  giftCardTitle: "Only regions where Apple lists gift cards as a way to pay",
  sorted: "Cheapest first by converted price; ",
  against: (region: string) => `percentages compare with the same plan in ${region}. `,
  noBase: "the selected region has no comparable price. ",
  noneComparable: "There is no comparable price right now, so nothing is ranked. Each region's reason and last observed list price are listed below.",
  details: "Tap a converted price for details. Regions marked “excl. tax” (US, Canada) add tax at checkout; rankings use list prices.",
  yearlyBefore: " “Less than monthly” uses local list prices in the same region: yearly ÷ (",
  yearlyAfter: " × 12), unaffected by exchange rates.",
  matrixTitle: (app: string) => `Every ${app} plan · by region`,
  matrixCaption: (plan: string) => `Sorted by ${plan}, cheapest first. Green marks a plan's lowest price worldwide; a dash means no comparable price in that region.`,
  collectedAt: "Collected",
  csv: "Download every region's price for this plan (CSV)",
  rss: (app: string) => `Follow ${app} price changes (RSS)`,
  region: "Region",
};
const TEXT: Dict<typeof zh> = { zh, en };

/** A plan's column label: its name, with the billing period unless the name already says it. */
function PlanLabel({ plan }: { plan: PlanRef }) {
  if (plan.period === "year") return <>{plan.label}</>;
  return (
    <>
      {plan.label}
      <small>{PERIOD_LABELS[LANG].month}</small>
    </>
  );
}

export function StoreApp({ app, plan }: { app: string; plan?: string }) {
  const t = useText(TEXT);
  const { data, error, retry } = useAppDetail(app);
  const [currency, setCurrency] = useCurrency();
  const [view, setView] = useQueryParam<View>("view", "regions", VIEWS);
  const board = data ? selectedBoard(data, plan) : null;
  usePageMeta(data && (board || !plan) ? appMeta(data, plan, LANG) : null);
  if (!data)
    return error === "没有这个应用" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );
  if (!board) return <NotFound />;
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {plan ? (
          <>
            <Link href={`/apps/${app}`}>{data.app.name}</Link>
            <span>/</span>
            {planName(board.plan)}
          </>
        ) : (
          data.app.name
        )}
      </div>
      <header className="store-app-header">
        <BrandIcon category={APP_BRAND[app]} size={40} />
        <div>
          <h1>{plan ? t.planTitle(planName(board.plan)) : t.appTitle(data.app.name)}</h1>
          <p>
            {data.app.provider} · {t.collected(beijingTime(data.observed_at ?? data.collected_at))} ·{" "}
            <StoreLink href={data.app.store_url}>{t.usPage}</StoreLink>
          </p>
        </div>
      </header>
      <div className="store-toolbar">
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          value={view}
          onValueChange={(next) => next && setView(next as View)}
          aria-label={t.view}
        >
          <ToggleGroupItem value="regions">{t.regions}</ToggleGroupItem>
          <ToggleGroupItem value="history">{t.trend}</ToggleGroupItem>
          <ToggleGroupItem value="plans">{t.plans}</ToggleGroupItem>
        </ToggleGroup>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>
      {view !== "plans" ? (
        <RegionView
          trend={view === "history"}
          data={data}
          planId={board.plan.id}
          currency={currency}
          onShowHistory={() => setView("history")}
        />
      ) : (
        <PlanView data={data} currency={currency} />
      )}
      {data.unavailable.length > 0 && (
        <p className="store-caption">
          {t.unavailable(data.app.name, data.unavailable.map((r) => r.name).join(LIST_SEP))}
        </p>
      )}
      <p className="store-caption">
        {t.fx(data.fx.source, data.fx.updated_at)}
        <Link href="/about">{t.about}</Link>
      </p>
    </>
  );
}

function RegionView({
  data,
  planId,
  currency,
  trend,
  onShowHistory,
}: {
  trend: boolean;
  onShowHistory: () => void;
  data: AppDetailResponse;
  planId: string;
  currency: Currency;
}) {
  const t = useText(TEXT);
  const board = data.plans.find((b) => b.plan.id === planId)!;
  const { data: history, error, retry } = usePriceHistory(data.app.id, planId);
  const changes = React.useMemo(() => (history ? recentChanges(history, Date.now()) : undefined), [history]);
  const [area, setArea] = useQueryParam<Area | "all">("area", "all", ["all", ...AREAS]);
  const [query, setQuery] = React.useState("");
  const [gift, setGift] = useQueryParam<"0" | "1">("gift", "0", ["0", "1"]);
  const giftCard = gift === "1";
  const [code, setCode] = usePreference("bijia-region", "us");
  const regions = [...board.prices, ...board.excluded];
  const region = regions.find((r) => r.code === code) ?? regions.find((r) => r.code === "us") ?? regions[0];
  const base = board.prices.find((r) => r.code === region?.code);
  // Switching plans keeps the view and the filters.
  const kept = [trend && "view=history", area !== "all" && `area=${area}`, giftCard && "gift=1"].filter(Boolean).join("&");
  const planHref = (id: string) => `/apps/${data.app.id}/${id}${kept ? `?${kept}` : ""}`;
  const areas = AREAS.filter((a) => board.prices.some((p) => p.area === a));
  const prices = board.prices.filter(
    (p) => (area === "all" || p.area === area) && (!giftCard || takesGiftCard(p.code)) && matchRegion(query, p),
  );
  return (
    <>
      <Select value={planId} onValueChange={(id) => navigate(planHref(id))}>
        <SelectTrigger className="mobile-plan" aria-label={t.choosePlan}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {data.plans.map(({ plan }) => (
            <SelectItem key={plan.id} value={plan.id}>
              {planName(plan)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <nav className="store-plans" aria-label={t.choosePlan}>
        {data.plans.map((b) => (
          <Link key={b.plan.id} href={planHref(b.plan.id)} aria-current={b.plan.id === planId ? "page" : undefined}>
            <PlanLabel plan={b.plan} />
          </Link>
        ))}
      </nav>
      {trend ? (
        history ? (
          <PriceHistory history={history} currency={currency} />
        ) : error ? (
          <RequestError message={error} retry={retry} />
        ) : (
          <p role="status">{t.loadingTrend}</p>
        )
      ) : (
        <>
          {region && (
            <div className="store-toolbar">
              <RegionPicker regions={regions} code={region.code} onChange={setCode} />
              <ShareCardButton
                app={data.app.id}
                brand={APP_BRAND[data.app.id]}
                board={board}
                base={base}
                currency={currency}
                fxSource={data.fx.source}
              />
            </div>
          )}
          <PlanVerdict board={board} base={base} currency={currency} />
          {history && <LastChange history={history} onShow={onShowHistory} />}
          <SummaryCards board={board} currency={currency} base={base} region={region} />
          <RealCost key={planId} board={board} base={base} currency={currency} />
          <YearlyPayback boards={data.plans} board={board} base={base} />
          <section className="store-panel">
            <div className="store-panel-head">
              <h2>{t.ranking(planName(board.plan))}</h2>
              <div className="store-filters">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={area}
                  onValueChange={(next) => next && setArea(next as Area | "all")}
                  aria-label={t.byArea}
                >
                  <ToggleGroupItem value="all">{t.all}</ToggleGroupItem>
                  {areas.map((a) => (
                    <ToggleGroupItem key={a} value={a}>
                      {AREA_LABELS[a]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <Toggle variant="outline" size="sm" pressed={giftCard} onPressedChange={(on) => setGift(on ? "1" : "0")} title={t.giftCardTitle}>
                  {t.giftCard}
                </Toggle>
                <label className="store-search">
                  <Search size={14} aria-hidden="true" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.search}
                    aria-label={t.search}
                  />
                </label>
              </div>
            </div>
            <p className="store-caption">
              {t.sorted}
              {base ? t.against(base.name) : t.noBase}
              {t.details}
              {board.monthly && (
                <>
                  {t.yearlyBefore}
                  <Link href={`/apps/${data.app.id}/${board.monthly.id}`}>{planName(board.monthly)}</Link>
                  {t.yearlyAfter}
                </>
              )}
            </p>
            {board.prices.length ? (
              <PriceRanking
                key={planId}
                plan={planName(board.plan)}
                base={base}
                onSelect={setCode}
                prices={prices}
                currency={currency}
                total={board.prices.length}
                changes={changes}
              />
            ) : (
              <p className="store-empty">{t.noneComparable}</p>
            )}
            <ExcludedRegions excluded={board.excluded} open={!board.prices.length} />
            <p className="store-caption">
              <a href={`/data/apps/${data.app.id}/${planId}.csv`} download>
                {t.csv}
              </a>{" "}
              ·{" "}
              <a href={pageHref(`/feed.xml?app=${data.app.id}`)} target="_blank" rel="noopener">
                {t.rss(data.app.name)}
              </a>
            </p>
          </section>
        </>
      )}
    </>
  );
}

/** Every plan side by side, one row per region; the cheapest region of each plan is highlighted. */
function PlanView({ data, currency }: { data: AppDetailResponse; currency: Currency }) {
  const t = useText(TEXT);
  const [query, setQuery] = React.useState("");
  const narrow = useNarrow();
  const featured = data.plans.find((b) => b.plan.id === data.featured) ?? data.plans[0];
  const regions = new Map<string, { code: string; name: string; currency: string }>();
  for (const board of [featured, ...data.plans])
    for (const p of board.prices) if (!regions.has(p.code)) regions.set(p.code, p);
  const rows = [...regions.values()].filter((r) => matchRegion(query, r));
  return (
    <section className="store-panel">
      <div className="store-panel-head">
        <h2>{t.matrixTitle(data.app.name)}</h2>
        <label className="store-search">
          <Search size={14} aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
            aria-label={t.search}
          />
        </label>
      </div>
      <p className="store-caption">
        {t.matrixCaption(planName(featured.plan))}
      </p>
      {narrow ? (
        <ul className="price-cards">
          {rows.map((region) => {
            const prices = data.plans.map((b) => b.prices.find((p) => p.code === region.code));
            // One shared observation time goes in the footer; differing times stay on each plan.
            const times = [...new Set(prices.flatMap((p) => (p ? [p.observed_at] : [])))];
            return (
              <li key={region.code}>
                <article className="price-card plan-matrix-card">
                  <header>
                    <div className="price-card-title">
                      <RegionLabel price={region} />
                    </div>
                  </header>
                  <dl>
                    {data.plans.map((b, index) => {
                      const price = prices[index];
                      const vs = price && vsUsLabel(price);
                      return (
                        <div key={b.plan.id} data-mark={price?.mark ?? undefined}>
                          <dt>
                            <Link href={`/apps/${data.app.id}/${b.plan.id}`}>{b.plan.label}</Link>
                            {b.plan.period === "month" && <small>{PERIOD_LABELS[LANG].month}</small>}
                          </dt>
                          <dd>
                            {price ? (
                              <>
                                <b>{converted(price, currency)}</b>
                                <span>
                                  <a href={price.source_url} target="_blank" rel="noreferrer" className="price-card-local">
                                    {price.display_price}
                                  </a>
                                  <span className="price-card-vs" data-tone={vs?.tone}>
                                    {vs?.label}
                                  </span>
                                </span>
                                {times.length > 1 && (
                                  <time dateTime={price.observed_at}>{beijingTime(price.observed_at)}</time>
                                )}
                              </>
                            ) : (
                              <span className="store-none">—</span>
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                  {times.length === 1 && (
                    <footer className="price-card-meta">
                      <time dateTime={times[0]}>
                        {t.collectedAt} {beijingTime(times[0])}
                      </time>
                    </footer>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      ) : (
      <div className="store-table-wrap">
        <table className="store-matrix">
          <thead>
            <tr>
              <th scope="col">{t.region}</th>
              {data.plans.map((b) => (
                <th scope="col" key={b.plan.id}>
                  <Link href={`/apps/${data.app.id}/${b.plan.id}`}>{b.plan.label}</Link>
                  {b.plan.period === "month" && <small>{PERIOD_LABELS[LANG].month}</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((region) => (
              <tr key={region.code}>
                <th scope="row">
                  <Link href={`/regions/${region.code}`}>{region.name}</Link>
                  <small>{region.currency}</small>
                </th>
                {data.plans.map((b) => {
                  const price = b.prices.find((p) => p.code === region.code);
                  return (
                    <td key={b.plan.id} data-mark={price?.mark ?? undefined}>
                      {price ? (
                        <>
                          <b>{converted(price, currency)}</b>
                          <small>{price.display_price}</small>
                        </>
                      ) : (
                        <span className="store-none">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}
