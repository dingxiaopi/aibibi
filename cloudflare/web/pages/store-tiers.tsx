import * as React from "react";
import { Layers } from "lucide-react";
import { beijingTime, money, planName, tierMeta } from "../../shared/app-store-meta";
import { DEFAULT_TIER, hasPeriod, tierRegion, type Period, type TierResponse } from "../../shared/plan-tiers";
import type { RankedPrice } from "../../shared/app-prices";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { RegionPicker, usePreference } from "@/components/region-picker";
import { CurrencyToggle, TaxNote, YearlySaving, converted } from "@/components/app-prices";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { APP_BRAND, REASON_NAMES, useCurrency, usePageMeta, type Currency } from "../lib/app-store";
import { useApi } from "../lib/use-api";
import { NotFound } from "./store-not-found";
import { MyRegionStar, MyRegionsButton, MyRegionsCheapest } from "@/components/my-regions";
import { PriceCard } from "@/components/price-card";
import { useMyRegions } from "../lib/my-regions";
import { useNarrow } from "../lib/use-media";
import "./app-store.css";

const PERIOD_NAMES: Record<Period, string> = { month: "月付", year: "年付" };

/** How much cheaper (or dearer) the cheapest region is than the chosen one, in converted terms. */
function againstRegion(lowest: RankedPrice, base: RankedPrice | undefined, regionName: string) {
  if (!base || !(base.cny > 0)) return null;
  if (base.code === lowest.code) return { text: `${regionName}就是最低`, tone: "cheaper" as const };
  const pct = Math.round((1 - lowest.cny / base.cny) * 100);
  return pct > 0
    ? { text: `比${regionName}便宜 ${pct}%`, tone: "cheaper" as const }
    : { text: `与${regionName}相差不足 1%`, tone: undefined };
}

const amount = (price: RankedPrice, currency: Currency) => (currency === "USD" ? price.usd : price.cny);

export function StoreTiers({ tier: requested }: { tier?: string }) {
  const tier = requested ?? DEFAULT_TIER;
  React.useEffect(() => {
    if (!requested) history.replaceState(history.state, "", `/tiers/${DEFAULT_TIER}`);
  }, [requested]);
  const { data, error, retry } = useApi<TierResponse>(`/api/tiers/${tier}`);
  const [currency, setCurrency] = useCurrency();
  const [code, setCode] = usePreference("bijia-region", "us");
  const [chosen, setPeriod] = usePreference("bijia-tier-period", "month");
  const narrow = useNarrow();
  const { codes: mine } = useMyRegions();
  usePageMeta(data ? tierMeta(data) : null);
  if (!data)
    return error === "没有这个档位" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取同档价格…" />
    );

  const years = hasPeriod(data, "year");
  const period: Period = chosen === "year" && years ? "year" : "month";
  const region = data.regions.find((r) => r.code === code) ?? data.regions.find((r) => r.code === "us") ?? data.regions[0];
  const rows = region ? tierRegion(data, period, region.code) : [];
  const priced = rows.filter((r) => r.best);
  const cheapest = priced[0]?.best ?? null;
  const boards = data.apps.flatMap(({ app, plans }) =>
    plans.filter((b) => b.plan.period === period).map((board) => ({ app, board })),
  );

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>同档对比<span>/</span>
        {data.tier.name}档
      </div>
      <div className="catalog-page-title tier-title">
        <h1>{data.tier.name}档横向对比</h1>
        <p>
          {data.tier.summary}。同一地区的 App Store 标价并排比较，月付与年付分开；只列近 {data.stale_days}{" "}
          天采集成功的价格，采集于 {beijingTime(data.collected_at)}。
        </p>
      </div>
      <nav className="tier-tabs" aria-label="档位">
        {data.tiers.map((t) => (
          <Link key={t.id} href={`/tiers/${t.id}`} aria-current={t.id === data.tier.id ? "page" : undefined}>
            <Layers size={15} aria-hidden="true" />
            {t.name}档
          </Link>
        ))}
      </nav>
      <div className="store-toolbar tier-controls">
        {region && <RegionPicker regions={data.regions} code={region.code} onChange={setCode} />}
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={period}
          onValueChange={(next) => next && setPeriod(next)}
          aria-label="计费周期"
        >
          <ToggleGroupItem value="month">月付</ToggleGroupItem>
          <ToggleGroupItem value="year" disabled={!years} title={years ? undefined : `${data.tier.name}档没有年付套餐`}>
            年付
          </ToggleGroupItem>
        </ToggleGroup>
        <MyRegionsButton />
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>

      <section className="store-section">
        <h2>
          {region?.name} · {data.tier.name}档{PERIOD_NAMES[period]}
        </h2>
        <p className="store-caption">
          {priced.length
            ? `${priced.length} 家在${region?.name}有可比价格，按各家最低价从低到高排列；排名是该套餐在全部可比地区中从便宜到贵的位置。`
            : `${region?.name}暂无${data.tier.name}档${PERIOD_NAMES[period]}的可比价格。`}
        </p>
        <div className="tier-grid">
          {rows.map(({ app, cells, best }) => (
            <article
              className="tier-card"
              key={app.id}
              data-empty={!cells.length || undefined}
            >
              <header>
                <BrandIcon category={APP_BRAND[app.id]} size={22} />
                <h3>
                  <Link href={`/apps/${app.id}`}>{app.name}</Link>
                </h3>
                {best && cheapest && best.cny === cheapest.cny && priced.length > 1 && (
                  <span className="tier-badge">本区最低</span>
                )}
              </header>
              {!cells.length ? (
                <p className="store-none">
                  没有{data.tier.name}档{PERIOD_NAMES[period]}套餐
                </p>
              ) : (
                <ul>
                  {cells.map(({ plan, price, reason, total }) => (
                    <li
                      key={plan.id}
                      data-lowest={(price && cheapest && price.cny === cheapest.cny && priced.length > 1) || undefined}
                    >
                      <Link href={`/apps/${app.id}/${plan.id}`} className="tier-plan">
                        {planName(plan)}
                      </Link>
                      {price ? (
                        <>
                          <strong className="tier-amount">
                            {converted(price, currency)}
                            {cheapest && price.cny > cheapest.cny && (
                              <small>+{money(amount(price, currency) - amount(cheapest, currency), currency)}</small>
                            )}
                          </strong>
                          <span className="store-local">
                            {price.display_price}
                            {price.tax && " · 不含税"}
                          </span>
                          <TaxNote price={price} currency={currency} compact />
                          <YearlySaving price={price} />
                          <span className="store-rank-of" data-mark={price.mark ?? undefined}>
                            全球第 {price.rank} / {total}
                            <i aria-hidden="true" style={{ width: `${(price.rank / Math.max(total, 1)) * 100}%` }} />
                          </span>
                          <time dateTime={price.observed_at}>{beijingTime(price.observed_at)}</time>
                        </>
                      ) : (
                        <span className="store-none">{REASON_NAMES[reason ?? "unchecked"]}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </section>

      <MyRegionsCheapest
        rows={boards}
        currency={currency}
        title={`你的地区里 · ${data.tier.name}档${PERIOD_NAMES[period]}`}
        caption={`${data.tier.name}档${PERIOD_NAMES[period]}套餐在你收藏的地区里最便宜的标价，按折算价从低到高，并与全球最低比较。`}
      />
      <section className="store-section">
        <h2>每个套餐最便宜的地区</h2>
        <p className="store-caption">
          {data.tier.name}档{PERIOD_NAMES[period]}套餐在全部 {data.regions.length} 个地区里最便宜的地方，按折算价从低到高。
        </p>
        <ul className={narrow ? "price-cards" : "tier-cheapest"}>
          {[...boards]
            .sort((a, b) => (a.board.lowest?.cny ?? Infinity) - (b.board.lowest?.cny ?? Infinity))
            .map(({ app, board }) => {
              const lowest = board.lowest;
              const base = region ? board.prices.find((p) => p.code === region.code) : undefined;
              const vs = lowest && region ? againstRegion(lowest, base, region.name) : null;
              const planLink = (
                <Link href={`/apps/${app.id}/${board.plan.id}`} className="tier-plan">
                  <BrandIcon category={APP_BRAND[app.id]} size={18} />
                  {planName(board.plan)}
                </Link>
              );
              if (narrow)
                return (
                  <li key={`${app.id}/${board.plan.id}`}>
                    {lowest ? (
                      <PriceCard
                        price={lowest}
                        currency={currency}
                        heading={planLink}
                        showRegion
                        showMark={false}
                        mine={mine.includes(lowest.code)}
                        aside={<MyRegionStar code={lowest.code} name={lowest.name} />}
                        notes={<TaxNote price={lowest} currency={currency} compact />}
                        meta={
                          region?.code !== "us" && (
                          <span className="store-delta" data-tone={vs?.tone}>
                            {vs?.text ?? `${region?.name ?? ""}暂无可比价格`}
                          </span>
                          )
                        }
                      />
                    ) : (
                      <article className="price-card" data-empty>
                        <header>
                          <div className="price-card-title">{planLink}</div>
                        </header>
                        <span className="store-none">暂无可比较的 App Store 价格</span>
                      </article>
                    )}
                  </li>
                );
              return (
                <li key={`${app.id}/${board.plan.id}`}>
                  <Link href={`/apps/${app.id}/${board.plan.id}`} className="tier-plan">
                    <BrandIcon category={APP_BRAND[app.id]} size={18} />
                    {planName(board.plan)}
                  </Link>
                  {lowest ? (
                    <>
                      <Link href={`/regions/${lowest.code}`} className="tier-region">
                        {lowest.name}
                      </Link>
                      <strong className="tier-amount">{converted(lowest, currency)}</strong>
                      <span className="store-local">
                        {lowest.display_price}
                        {lowest.tax && " · 不含税"}
                        <TaxNote price={lowest} currency={currency} compact />
                      </span>
                      <span className="store-delta" data-tone={vs?.tone}>
                        {vs?.text ?? `${region?.name ?? ""}暂无可比价格`}
                      </span>
                      <time dateTime={lowest.observed_at}>{beijingTime(lowest.observed_at)}</time>
                    </>
                  ) : (
                    <span className="store-none">暂无可比较的 App Store 价格</span>
                  )}
                </li>
              );
            })}
        </ul>
      </section>
      <p className="store-caption">
        折算使用 {data.fx.source} 汇率（{data.fx.updated_at}），仅作比较；未上架、缺价、待核对、采集失败或超过{" "}
        {data.stale_days} 天的价格不参与比较。档位按各家套餐的定位划分，不同档位之间不做比较。
        <Link href="/about">数据说明</Link>
      </p>
    </>
  );
}

