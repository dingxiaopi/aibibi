import * as React from "react";
import { Layers } from "lucide-react";
import { PERIOD_LABELS, money, tierLabel, tierMeta, tierSummary } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, pageHref, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { DEFAULT_TIER, hasPeriod, tierRegion, type Period, type TierResponse } from "../../shared/plan-tiers";
import type { RankedPrice } from "../../shared/app-prices";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { RegionPicker } from "@/components/region-picker";
import { usePreference } from "../lib/use-preference";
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

const PERIOD_NAMES = PERIOD_LABELS[LANG];

const zh = {
  isLowest: (region: string) => `${region}就是最低`,
  cheaper: (region: string, pct: number) => `比${region}便宜 ${pct}%`,
  tiny: (region: string) => `与${region}相差不足 1%`,
  loading: "正在读取同档价格…",
  crumb: "同档对比",
  title: (tier: string) => `${tier}横向对比`,
  intro: (summary: string, days: number, at: string) =>
    `${summary}。同一地区的 App Store 标价并排比较，月付与年付分开；只列近 ${days} 天采集成功的价格，采集于 ${at}。`,
  tiers: "档位",
  period: "计费周期",
  noYearly: (tier: string) => `${tier}没有年付套餐`,
  heading: (region: string, tier: string, period: string) => `${region} · ${tier}${period}`,
  priced: (n: number, region: string) =>
    `${n} 家在${region}有可比价格，按各家最低价从低到高排列；排名是该套餐在全部可比地区中从便宜到贵的位置。`,
  nonePriced: (region: string, tier: string, period: string) => `${region}暂无${tier}${period}的可比价格。`,
  regionLowest: "本区最低",
  noPlan: (tier: string, period: string) => `没有${tier}${period}套餐`,
  exclTax: " · 不含税",
  globalRank: (rank: number, total: number) => `全球第 ${rank} / ${total}`,
  mineTitle: (tier: string, period: string) => `你的地区里 · ${tier}${period}`,
  mineCaption: (tier: string, period: string) =>
    `${tier}${period}套餐在你收藏的地区里最便宜的标价，按折算价从低到高，并与全球最低比较。`,
  cheapest: "每个套餐最便宜的地区",
  cheapestCaption: (tier: string, period: string, n: number) =>
    `${tier}${period}套餐在全部 ${n} 个地区里最便宜的地方，按折算价从低到高。`,
  noRegionPrice: (region: string) => `${region}暂无可比价格`,
  noPrice: "暂无可比较的 App Store 价格",
  foot: (source: string, updated: string, days: number) =>
    `折算使用 ${source} 汇率（${updated}），仅作比较；未上架、缺价、待核对、采集失败或超过 ${days} 天的价格不参与比较。档位按各家套餐的定位划分，不同档位之间不做比较。`,
  about: "数据说明",
};
const en: typeof zh = {
  isLowest: (region: string) => `${region} is the lowest`,
  cheaper: (region: string, pct: number) => `${pct}% cheaper than ${region}`,
  tiny: (region: string) => `within 1% of ${region}`,
  loading: "Loading same-tier prices…",
  crumb: "Same-tier comparison",
  title: (tier: string) => `${tier} side by side`,
  intro: (summary: string, days: number, at: string) =>
    `${summary}. App Store list prices compared side by side in one region, monthly and yearly separately; only prices collected in the last ${days} days are listed, collected ${at}.`,
  tiers: "Tiers",
  period: "Billing period",
  noYearly: (tier: string) => `The ${tier} has no yearly plans`,
  heading: (region: string, tier: string, period: string) => `${region} · ${tier}, ${period}`,
  priced: (n: number, region: string) =>
    `${n} ${n === 1 ? "app has" : "apps have"} a comparable price in ${region}, cheapest app first; the rank is the plan's position among all comparable regions.`,
  nonePriced: (region: string, tier: string, period: string) => `${region} has no comparable ${period} ${tier} price yet.`,
  regionLowest: "Lowest here",
  noPlan: (tier: string, period: string) => `No ${period} ${tier} plan`,
  exclTax: " · excl. tax",
  globalRank: (rank: number, total: number) => `${rank} of ${total} worldwide`,
  mineTitle: (tier: string, period: string) => `In your regions · ${tier}, ${period}`,
  mineCaption: (tier: string, period: string) =>
    `The cheapest list price of each ${period} ${tier} plan among your saved regions, cheapest first, compared with the global lowest.`,
  cheapest: "Cheapest region of each plan",
  cheapestCaption: (tier: string, period: string, n: number) =>
    `Where each ${period} ${tier} plan is cheapest among all ${n} regions, cheapest first.`,
  noRegionPrice: (region: string) => `No comparable price in ${region}`,
  noPrice: "No comparable App Store price yet",
  foot: (source: string, updated: string, days: number) =>
    `Conversions use ${source} exchange rates (${updated}), for comparison only; prices not offered, missing, needing review, failed or older than ${days} days are left out. Tiers follow each app's positioning of its plans, and different tiers are never compared. `,
  about: "About the data",
};
const TEXT: Dict<typeof zh> = { zh, en };

/** How much cheaper (or dearer) the cheapest region is than the chosen one, in converted terms. */
function againstRegion(lowest: RankedPrice, base: RankedPrice | undefined, regionName: string) {
  const t = TEXT[LANG];
  if (!base || !(base.cny > 0)) return null;
  if (base.code === lowest.code) return { text: t.isLowest(regionName), tone: "cheaper" as const };
  const pct = Math.round((1 - lowest.cny / base.cny) * 100);
  return pct > 0
    ? { text: t.cheaper(regionName, pct), tone: "cheaper" as const }
    : { text: t.tiny(regionName), tone: undefined };
}

const amount = (price: RankedPrice, currency: Currency) => (currency === "USD" ? price.usd : price.cny);

export function StoreTiers({ tier: requested }: { tier?: string }) {
  const t = useText(TEXT);
  const tier = requested ?? DEFAULT_TIER;
  React.useEffect(() => {
    if (!requested) history.replaceState(history.state, "", pageHref(`/tiers/${DEFAULT_TIER}`));
  }, [requested]);
  const { data, error, retry } = useApi<TierResponse>(`/api/tiers/${tier}`);
  const [currency, setCurrency] = useCurrency();
  const [code, setCode] = usePreference("bijia-region", "us");
  const [chosen, setPeriod] = usePreference("bijia-tier-period", "month");
  const narrow = useNarrow();
  const { codes: mine } = useMyRegions();
  usePageMeta(data ? tierMeta(data, LANG) : null);
  if (!data)
    return error === "没有这个档位" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );

  const years = hasPeriod(data, "year");
  const period: Period = chosen === "year" && years ? "year" : "month";
  const region = data.regions.find((r) => r.code === code) ?? data.regions.find((r) => r.code === "us") ?? data.regions[0];
  const rows = region ? tierRegion(data, period, region.code) : [];
  const priced = rows.filter((r) => r.best);
  const cheapest = priced[0]?.best ?? null;
  const tierName = tierLabel(data.tier, LANG);
  const periodName = PERIOD_NAMES[period];
  const boards = data.apps.flatMap(({ app, plans }) =>
    plans.filter((b) => b.plan.period === period).map((board) => ({ app, board })),
  );

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.crumb}
        <span>/</span>
        {tierName}
      </div>
      <div className="catalog-page-title tier-title">
        <h1>{t.title(tierName)}</h1>
        <p>{t.intro(tierSummary(data.tier, LANG), data.stale_days, beijingTime(data.collected_at))}</p>
      </div>
      <nav className="tier-tabs" aria-label={t.tiers}>
        {data.tiers.map((x) => (
          <Link key={x.id} href={`/tiers/${x.id}`} aria-current={x.id === data.tier.id ? "page" : undefined}>
            <Layers size={15} aria-hidden="true" />
            {tierLabel(x, LANG)}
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
          aria-label={t.period}
        >
          <ToggleGroupItem value="month">{PERIOD_NAMES.month}</ToggleGroupItem>
          <ToggleGroupItem value="year" disabled={!years} title={years ? undefined : t.noYearly(tierName)}>
            {PERIOD_NAMES.year}
          </ToggleGroupItem>
        </ToggleGroup>
        <MyRegionsButton />
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>

      <section className="store-section">
        <h2>
          {t.heading(region?.name ?? "", tierName, periodName)}
        </h2>
        <p className="store-caption">
          {priced.length
            ? t.priced(priced.length, region?.name ?? "")
            : t.nonePriced(region?.name ?? "", tierName, periodName)}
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
                  <span className="tier-badge">{t.regionLowest}</span>
                )}
              </header>
              {!cells.length ? (
                <p className="store-none">{t.noPlan(tierName, periodName)}</p>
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
                            {price.tax && t.exclTax}
                          </span>
                          <TaxNote price={price} currency={currency} compact />
                          <YearlySaving price={price} />
                          <span className="store-rank-of" data-mark={price.mark ?? undefined}>
                            {t.globalRank(price.rank, total)}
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
        title={t.mineTitle(tierName, periodName)}
        caption={t.mineCaption(tierName, periodName)}
      />
      <section className="store-section">
        <h2>{t.cheapest}</h2>
        <p className="store-caption">{t.cheapestCaption(tierName, periodName, data.regions.length)}</p>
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
                            {vs?.text ?? t.noRegionPrice(region?.name ?? "")}
                          </span>
                          )
                        }
                      />
                    ) : (
                      <article className="price-card" data-empty>
                        <header>
                          <div className="price-card-title">{planLink}</div>
                        </header>
                        <span className="store-none">{t.noPrice}</span>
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
                        {lowest.tax && t.exclTax}
                        <TaxNote price={lowest} currency={currency} compact />
                      </span>
                      <span className="store-delta" data-tone={vs?.tone}>
                        {vs?.text ?? t.noRegionPrice(region?.name ?? "")}
                      </span>
                      <time dateTime={lowest.observed_at}>{beijingTime(lowest.observed_at)}</time>
                    </>
                  ) : (
                    <span className="store-none">{t.noPrice}</span>
                  )}
                </li>
              );
            })}
        </ul>
      </section>
      <p className="store-caption">
        {t.foot(data.fx.source, data.fx.updated_at, data.stale_days)}
        <Link href="/about">{t.about}</Link>
      </p>
    </>
  );
}

