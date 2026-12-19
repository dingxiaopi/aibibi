import { AREAS, AREA_NAMES } from "../../shared/app-prices";
import { APP_NAMES, beijingTime, planName, regionMeta, regionsMeta } from "../../shared/app-store-meta";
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

/** One region card with a star to save it; the star sits beside the link, not inside it. */
function RegionCard({ region: r, mine }: { region: RegionsResponse["regions"][number]; mine: boolean }) {
  return (
    <div className="my-region-card" data-mine={mine || undefined}>
      <Link href={`/regions/${r.code}`} className="store-region-card" data-empty={r.plans === 0 || undefined}>
        <b>{r.name}</b>
        <small>{r.currency}</small>
        <span>{r.plans ? `${r.apps} 款应用 · ${r.plans} 个套餐有价格` : "暂无可比较价格"}</span>
      </Link>
      <MyRegionStar code={r.code} name={r.name} />
    </div>
  );
}

export function StoreRegions() {
  const { data, error, retry } = useRegions();
  const { codes } = useMyRegions();
  usePageMeta(data ? regionsMeta(data) : null);
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label="正在读取地区…" />;
  const groups = [
    ...AREAS.map((area) => [AREA_NAMES[area], data.regions.filter((r) => r.area === area)] as const),
    ["其他", data.regions.filter((r) => !r.area)] as const,
  ].filter(([, items]) => items.length);
  const mine = codes.flatMap((c) => data.regions.filter((r) => r.code === c));
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>按地区
      </div>
      <div className="catalog-page-title">
        <h1>按地区查看 App Store 价格</h1>
        <p>
          {data.regions.length} 个地区，选择 Apple 账户所在地区，查看 {APP_NAMES}
          各套餐的本币标价和全球排名。
        </p>
      </div>
      <section className="store-section">
        <h2 className="my-region-heading">
          我的地区
          <MyRegionsButton />
        </h2>
        {mine.length ? (
          <div className="store-region-grid">
            {mine.map((r) => (
              <RegionCard key={r.code} region={r} mine />
            ))}
          </div>
        ) : (
          <p className="store-caption">
            点地区卡片右上角的星标，收藏你有 Apple 账户的地区；首页、套餐页和同档对比会优先显示它们。只保存在这个浏览器里，不会上传。
          </p>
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
  const { data, error, retry } = useRegionDetail(code);
  const [currency, setCurrency] = useCurrency();
  const narrow = useNarrow();
  usePageMeta(data ? regionMeta(data) : null);
  if (!data)
    return error === "没有这个地区" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格…" />
    );
  const region = data.region;
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        <Link href="/regions">按地区</Link>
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
          {region.name} App Store AI 订阅价格
        </h1>
        <p>
          币种 {region.currency}
          {region.area ? ` · ${AREA_NAMES[region.area]}` : ""} · 采集于 {beijingTime(data.collected_at)}。
          排名是该套餐在全部可比地区中从便宜到贵的位置。
        </p>
        {region.tax && (
          <p className="store-tax-notice">
            {region.name} App Store 的标价不含税：{region.tax.note}。
            {taxRange(region.tax) ? `下方按 ${taxRange(region.tax)} 估算含税价区间，仅供参考。` : "各地税率不同，本站不估算含税价。"}
            <StoreLink href={region.tax.source}>税率来源</StoreLink>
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
            {status !== "unavailable" && <StoreLink href={store_url}>{region.name} App Store 页面</StoreLink>}
          </div>
          {status === "unavailable" ? (
            <p className="store-empty">{`${region.name}的 App Store 未上架 ${app.name}。`}</p>
          ) : status === "failed" || status === "unchecked" ? (
            <p className="store-empty">{status === "failed" ? "最近一次采集失败，暂无可比较价格。" : "尚未采集这个地区。"}</p>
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
                      <span className="store-none">{reason ? REASON_NAMES[reason] : "暂无价格"}</span>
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
                        第 {price.rank} / {total}
                        <i aria-hidden="true" style={{ width: `${(price.rank / Math.max(total, 1)) * 100}%` }} />
                      </span>
                    </>
                  ) : (
                    <span className="store-none">{reason ? REASON_NAMES[reason] : "暂无价格"}</span>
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
