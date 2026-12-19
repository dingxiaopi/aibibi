import { AREAS } from "../../shared/app-prices";
import { appNames, regionMeta, regionsMeta } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { AREA_LABELS } from "@/components/region-picker";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, StoreLink, TaxNote, VsUs, YearlySaving, converted } from "@/components/app-prices";
import { taxRange } from "../../shared/app-store-meta";
import {
  APP_BRAND,
  REASON_NAMES,
  useCurrency,
  usePageMeta,
  useRegionDetail,
  useRegions,
} from "../lib/app-store";
import { NotFound } from "./store-not-found";
import { MyRegionStar, MyRegionsButton } from "@/components/my-regions";
import { useMyRegions } from "../lib/my-regions";
import { useNarrow } from "../lib/use-media";
import { PriceCard } from "@/components/price-card";
import { regionFlag } from "../../shared/region-flag";
import type { RegionsResponse } from "../../shared/app-prices";
import "./app-store.css";

const zh = {
  priced: (apps: number, plans: number) => `${apps} 款应用 · ${plans} 个套餐有价格`,
  none: "暂无可比较价格",
  loadingRegions: "正在读取地区…",
  loading: "正在读取价格…",
  other: "其他",
  byRegion: "按地区",
  title: "按地区查看 App Store 价格",
  intro: (n: number, apps: string) => `${n} 个地区，选择 Apple 账户所在地区，查看 ${apps} 各套餐的本币标价和全球排名。`,
  mine: "我的地区",
  mineHint:
    "点地区卡片右上角的星标，收藏你有 Apple 账户的地区；首页、套餐页和同档对比会优先显示它们。只保存在这个浏览器里，不会上传。",
  regionTitle: (region: string) => `${region} App Store AI 订阅价格`,
  meta: (currency: string, area: string, at: string) =>
    `币种 ${currency}${area ? ` · ${area}` : ""} · 采集于 ${at}。排名是该套餐在全部可比地区中从便宜到贵的位置。`,
  tax: (region: string, note: string, range: string | null) =>
    `${region} App Store 的标价不含税：${note}。${range ? `下方按 ${range} 估算含税价区间，仅供参考。` : "各地税率不同，本站不估算含税价。"}`,
  taxSource: "税率来源",
  storePage: (region: string) => `${region} App Store 页面`,
  notOffered: (region: string, app: string) => `${region}的 App Store 未上架 ${app}。`,
  failed: "最近一次采集失败，暂无可比较价格。",
  unchecked: "尚未采集这个地区。",
  noPrice: "暂无价格",
  rank: (rank: number, total: number) => `第 ${rank} / ${total}`,
};
const en: typeof zh = {
  priced: (apps: number, plans: number) => `${apps} apps · ${plans} plans with a price`,
  none: "No comparable price",
  loadingRegions: "Loading regions…",
  loading: "Loading prices…",
  other: "Other",
  byRegion: "By region",
  title: "App Store prices by region",
  intro: (n: number, apps: string) =>
    `${n} regions. Pick the region of your Apple Account to see the local list prices and global ranks of every ${apps} plan.`,
  mine: "My regions",
  mineHint:
    "Tap the star on a region card to save the regions you have an Apple Account in; the home, plan and same-tier pages show them first. Saved only in this browser and never uploaded.",
  regionTitle: (region: string) => `AI subscription prices in the ${region} App Store`,
  meta: (currency: string, area: string, at: string) =>
    `Currency ${currency}${area ? ` · ${area}` : ""} · collected ${at}. The rank is the plan's position among all comparable regions, cheapest first.`,
  tax: (region: string, note: string, range: string | null) =>
    `App Store list prices in ${region} exclude tax: ${note}. ${range ? `An estimated range with tax from ${range} is shown below, for reference only. ` : "Rates vary, so this site does not estimate the price with tax. "}`,
  taxSource: "Tax rate source",
  storePage: (region: string) => `${region} App Store page`,
  notOffered: (region: string, app: string) => `The ${region} App Store does not offer ${app}.`,
  failed: "The last collection failed; no comparable price yet.",
  unchecked: "This region has not been collected yet.",
  noPrice: "No price",
  rank: (rank: number, total: number) => `${rank} of ${total}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

/** One region card with a star to save it; the star sits beside the link, not inside it. */
function RegionCard({ region: r, mine }: { region: RegionsResponse["regions"][number]; mine: boolean }) {
  const t = useText(TEXT);
  return (
    <div className="my-region-card" data-mine={mine || undefined}>
      <Link href={`/regions/${r.code}`} className="store-region-card" data-empty={r.plans === 0 || undefined}>
        <b>{r.name}</b>
        <small>{r.currency}</small>
        <span>{r.plans ? t.priced(r.apps, r.plans) : t.none}</span>
      </Link>
      <MyRegionStar code={r.code} name={r.name} />
    </div>
  );
}

export function StoreRegions() {
  const t = useText(TEXT);
  const { data, error, retry } = useRegions();
  const { codes } = useMyRegions();
  usePageMeta(data ? regionsMeta(data, LANG) : null);
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label={t.loadingRegions} />;
  const groups = [
    ...AREAS.map((area) => [AREA_LABELS[area], data.regions.filter((r) => r.area === area)] as const),
    [t.other, data.regions.filter((r) => !r.area)] as const,
  ].filter(([, items]) => items.length);
  const mine = codes.flatMap((c) => data.regions.filter((r) => r.code === c));
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.byRegion}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title}</h1>
        <p>{t.intro(data.regions.length, appNames(LANG))}</p>
      </div>
      <section className="store-section">
        <h2 className="my-region-heading">
          {t.mine}
          <MyRegionsButton />
        </h2>
        {mine.length ? (
          <div className="store-region-grid">
            {mine.map((r) => (
              <RegionCard key={r.code} region={r} mine />
            ))}
          </div>
        ) : (
          <p className="store-caption">{t.mineHint}</p>
        )}
      </section>
      {groups.map(([label, items]) => (
        <section className="store-section" key={label}>
          <h2>{label}</h2>
          <div className="store-region-grid">
            {items.map((r) => (
              <RegionCard key={r.code} region={r} mine={codes.includes(r.code)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function StoreRegion({ code }: { code: string }) {
  const t = useText(TEXT);
  const { data, error, retry } = useRegionDetail(code);
  const [currency, setCurrency] = useCurrency();
  const narrow = useNarrow();
  usePageMeta(data ? regionMeta(data, LANG) : null);
  if (!data)
    return error === "没有这个地区" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );
  const region = data.region;
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        <Link href="/regions">{t.byRegion}</Link>
        <span>/</span>
        {region.name}
      </div>
      <div className="catalog-page-title">
        <h1>
          {narrow && regionFlag(region.code) && (
            <span className="price-card-flag" aria-hidden="true">
              {regionFlag(region.code)}{" "}
            </span>
          )}
          {t.regionTitle(region.name)}
        </h1>
        <p>{t.meta(region.currency, region.area ? AREA_LABELS[region.area] : "", beijingTime(data.collected_at))}</p>
        {region.tax && (
          <p className="store-tax-notice">
            {t.tax(region.name, region.tax.note, taxRange(region.tax))}
            <StoreLink href={region.tax.source}>{t.taxSource}</StoreLink>
          </p>
        )}
        <div className="store-toolbar">
          <MyRegionStar code={region.code} name={region.name} label />
          <CurrencyToggle value={currency} onChange={setCurrency} />
        </div>
      </div>
      {data.apps.map(({ app, status, store_url, plans }) => (
        <section className="store-panel" key={app.id}>
          <div className="store-panel-head">
            <h2 className="store-app-title">
              <BrandIcon category={APP_BRAND[app.id]} size={22} />
              <Link href={`/apps/${app.id}`}>{app.name}</Link>
            </h2>
            {status !== "unavailable" && <StoreLink href={store_url}>{t.storePage(region.name)}</StoreLink>}
          </div>
          {status === "unavailable" ? (
            <p className="store-empty">{t.notOffered(region.name, app.name)}</p>
          ) : status === "failed" || status === "unchecked" ? (
            <p className="store-empty">{status === "failed" ? t.failed : t.unchecked}</p>
          ) : narrow ? (
            <ul className="price-cards">
              {plans.map(({ plan, price, total, reason }) => (
                <li key={plan.id}>
                  {price ? (
                    <PriceCard
                      price={price}
                      currency={currency}
                      total={total}
                      heading={<Link href={`/apps/${app.id}/${plan.id}`}>{planName(plan)}</Link>}
                      notes={
                        <>
                          <YearlySaving price={price} />
                          <TaxNote price={price} currency={currency} compact />
                        </>
                      }
                    />
                  ) : (
                    <article className="price-card" data-empty>
                      <header>
                        <div className="price-card-title">
                          <Link href={`/apps/${app.id}/${plan.id}`}>{planName(plan)}</Link>
                        </div>
                      </header>
                      <span className="store-none">{reason ? REASON_NAMES[reason] : t.noPrice}</span>
                    </article>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="store-region-plans">
              {plans.map(({ plan, price, total, reason }) => (
                <li key={plan.id}>
                  <Link href={`/apps/${app.id}/${plan.id}`} className="store-region-plan-name">
                    {planName(plan)}
                    {price && <YearlySaving price={price} />}
                  </Link>
                  {price ? (
                    <>
                      <span className="store-local">{price.display_price}</span>
                      <b className="store-converted">
                        {converted(price, currency)}
                        <TaxNote price={price} currency={currency} compact />
                      </b>
                      <VsUs price={price} />
                      <span className="store-rank-of" data-mark={price.mark ?? undefined}>
                        {t.rank(price.rank, total)}
                        <i aria-hidden="true" style={{ width: `${(price.rank / Math.max(total, 1)) * 100}%` }} />
                      </span>
                    </>
                  ) : (
                    <span className="store-none">{reason ? REASON_NAMES[reason] : t.noPrice}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
