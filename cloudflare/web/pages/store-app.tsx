import * as React from "react";
import { RegionPicker, usePreference } from "@/components/region-picker";
import { Search } from "lucide-react";
import { AREAS, AREA_NAMES, type AppDetailResponse, type Area } from "../../shared/app-prices";
import { appMeta, beijingTime, planName, selectedBoard } from "../../shared/app-store-meta";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
import { PriceHistory } from "@/components/price-history";
import { recentChanges } from "../../shared/price-history";
import { NotFound } from "./store-not-found";
import { MyRegionsBoard } from "@/components/my-regions";
import { mineFirst, useMyRegions } from "../lib/my-regions";
import { useNarrow } from "../lib/use-media";
import { MyRegionStar } from "@/components/my-region-star";
import { RegionLabel, vsUsLabel } from "@/components/price-card";
import "./app-store.css";

type View = "regions" | "plans" | "history";

export function StoreApp({ app, plan }: { app: string; plan?: string }) {
  const { data, error, retry } = useAppDetail(app);
  const [currency, setCurrency] = useCurrency();
  const [view, setView] = React.useState<View>("regions");
  const board = data ? selectedBoard(data, plan) : null;
  usePageMeta(data && (board || !plan) ? appMeta(data, plan) : null);
  if (!data)
    return error === "没有这个应用" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格…" />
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
          <h1>{plan ? `${planName(board.plan)} 哪个区最便宜` : `${data.app.name} 各地区 App Store 价格`}</h1>
          <p>
            {data.app.provider} · 采集于 {beijingTime(data.collected_at)} ·{" "}
            <StoreLink href={data.app.store_url}>美区 App Store 页面</StoreLink>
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
          aria-label="对比方式"
        >
          <ToggleGroupItem value="regions">地区对比</ToggleGroupItem>
          <ToggleGroupItem value="history">价格走势</ToggleGroupItem>
          <ToggleGroupItem value="plans">套餐对比</ToggleGroupItem>
        </ToggleGroup>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>
      {view !== "plans" ? (
        <RegionView trend={view === "history"} data={data} planId={board.plan.id} currency={currency} />
      ) : (
        <PlanView data={data} currency={currency} />
      )}
      {data.unavailable.length > 0 && (
        <p className="store-caption">
          {data.app.name} 在 {data.unavailable.map((r) => r.name).join("、")} 的 App Store 未上架。
        </p>
      )}
      <p className="store-caption">
        折算使用 {data.fx.source} 汇率（{data.fx.updated_at}），仅作比较；App Store
        标价的税费口径因地区而异，以结账页面为准。<Link href="/about">数据说明</Link>
      </p>
    </>
  );
}

function RegionView({
  data,
  planId,
  currency,
  trend,
}: {
  trend: boolean;
  data: AppDetailResponse;
  planId: string;
  currency: Currency;
}) {
  const board = data.plans.find((b) => b.plan.id === planId)!;
  const { data: history, error, retry } = usePriceHistory(data.app.id, planId);
  const changes = React.useMemo(() => (history ? recentChanges(history, Date.now()) : undefined), [history]);
  const [area, setArea] = React.useState<Area | "all" | "mine">("all");
  const { codes: mine } = useMyRegions();
  const [query, setQuery] = React.useState("");
  const [code, setCode] = usePreference("bijia-region", "us");
  const regions = [...board.prices, ...board.excluded];
  const region = regions.find((r) => r.code === code) ?? regions.find((r) => r.code === "us") ?? regions[0];
  const base = board.prices.find((r) => r.code === region?.code);
  const areas = AREAS.filter((a) => board.prices.some((p) => p.area === a));
  const text = query.trim().toLowerCase();
  const prices = board.prices.filter(
    (p) =>
      (area === "all" || p.area === area || (area === "mine" && mine.includes(p.code))) &&
      (!text || p.name.includes(text) || p.code === text || p.currency.toLowerCase() === text),
  );
  return (
    <>
      <Select value={planId} onValueChange={(id) => navigate(`/apps/${data.app.id}/${id}`)}>
        <SelectTrigger className="mobile-plan" aria-label="选择套餐">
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
      <div className="store-plans" role="tablist" aria-label="选择套餐">
        {data.plans.map((b) => (
          <button
            key={b.plan.id}
            type="button"
            role="tab"
            aria-selected={b.plan.id === planId}
            onClick={() => navigate(`/apps/${data.app.id}/${b.plan.id}`)}
          >
            {b.plan.label}
            {!b.plan.label.includes("年付") && <small>{b.plan.period === "year" ? "年付" : "月付"}</small>}
          </button>
        ))}
      </div>
      {trend ? (
        history ? (
          <PriceHistory history={history} currency={currency} />
        ) : error ? (
          <RequestError message={error} retry={retry} />
        ) : (
          <p role="status">正在读取价格走势…</p>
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
          <MyRegionsBoard board={board} currency={currency} onPick={setCode} />
          <SummaryCards board={board} currency={currency} base={base} region={region} />
          <section className="store-panel">
            <div className="store-panel-head">
              <h2>{planName(board.plan)} · 全球价格排行</h2>
              <div className="store-filters">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={area}
                  onValueChange={(next) => next && setArea(next as Area | "all" | "mine")}
                  aria-label="按洲筛选"
                >
                  <ToggleGroupItem value="all">全部</ToggleGroupItem>
                  {(mine.length > 0 || area === "mine") && <ToggleGroupItem value="mine">我的地区</ToggleGroupItem>}
                  {areas.map((a) => (
                    <ToggleGroupItem key={a} value={a}>
                      {AREA_NAMES[a]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <label className="store-search">
                  <Search size={14} aria-hidden="true" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜地区或币种"
                    aria-label="搜地区或币种"
                  />
                </label>
              </div>
            </div>
            <p className="store-caption">
              按折算价从低到高排列；{base ? `百分比相对${base.name}同一套餐。` : "所选地区暂无可比价格。"}
              点击折算价查看详情。 标「不含税」的地区（美国、加拿大）结账时另加税，排行按标价计算。
              {board.monthly && (
                <>
                  {" "}
                  「比月付省」用同一地区的本币标价计算：年付 ÷（
                  <Link href={`/apps/${data.app.id}/${board.monthly.id}`}>{planName(board.monthly)}</Link> ×
                  12），不受汇率影响。
                </>
              )}
            </p>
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
            <ExcludedRegions excluded={board.excluded} />
          </section>
        </>
      )}
    </>
  );
}

/** Every plan side by side, one row per region; the cheapest region of each plan is highlighted. */
function PlanView({ data, currency }: { data: AppDetailResponse; currency: Currency }) {
  const [query, setQuery] = React.useState("");
  const { codes: mine } = useMyRegions();
  const narrow = useNarrow();
  const featured = data.plans.find((b) => b.plan.id === data.featured) ?? data.plans[0];
  const regions = new Map<string, { code: string; name: string; currency: string }>();
  for (const board of [featured, ...data.plans])
    for (const p of board.prices) if (!regions.has(p.code)) regions.set(p.code, p);
  const text = query.trim().toLowerCase();
  const rows = mineFirst([...regions.values()], mine).filter(
    (r) => !text || r.name.includes(text) || r.code === text || r.currency.toLowerCase() === text,
  );
  return (
    <section className="store-panel">
      <div className="store-panel-head">
        <h2>{data.app.name} 各套餐 · 按地区对比</h2>
        <label className="store-search">
          <Search size={14} aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜地区或币种"
            aria-label="搜地区或币种"
          />
        </label>
      </div>
      <p className="store-caption">
        {mine.length > 0 ? "你收藏的地区排在最前，其余" : ""}按 {planName(featured.plan)} 从便宜到贵排列；绿色是该套餐全球最低。空白表示该地区没有可比较的价格。
      </p>
      {narrow ? (
        <ul className="price-cards">
          {rows.map((region) => {
            const prices = data.plans.map((b) => b.prices.find((p) => p.code === region.code));
            // One shared observation time goes in the footer; differing times stay on each plan.
            const times = [...new Set(prices.flatMap((p) => (p ? [p.observed_at] : [])))];
            return (
              <li key={region.code}>
                <article className="price-card plan-matrix-card" data-mine={mine.includes(region.code) || undefined}>
                  <header>
                    <div className="price-card-title">
                      <RegionLabel price={region} mine={mine.includes(region.code)} />
                    </div>
                    <MyRegionStar code={region.code} name={region.name} />
                  </header>
                  <dl>
                    {data.plans.map((b, index) => {
                      const price = prices[index];
                      const vs = price && vsUsLabel(price);
                      return (
                        <div key={b.plan.id} data-mark={price?.mark ?? undefined}>
                          <dt>
                            <Link href={`/apps/${data.app.id}/${b.plan.id}`}>{b.plan.label}</Link>
                            {!b.plan.label.includes("年付") && <small>{b.plan.period === "year" ? "年付" : "月付"}</small>}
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
                      <time dateTime={times[0]}>采集于 {beijingTime(times[0])}</time>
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
              <th scope="col">地区</th>
              {data.plans.map((b) => (
                <th scope="col" key={b.plan.id}>
                  <Link href={`/apps/${data.app.id}/${b.plan.id}`}>{b.plan.label}</Link>
                  {!b.plan.label.includes("年付") && <small>{b.plan.period === "year" ? "年付" : "月付"}</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((region) => (
              <tr key={region.code} data-mine={mine.includes(region.code) || undefined}>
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
