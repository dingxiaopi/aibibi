import { AREAS, regionsByPrice } from "../../shared/app-prices";
import { appNames, regionMeta, regionsMeta } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, LIST_SEP, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { AREA_LABELS, RegionPicker } from "@/components/region-picker";
import { usePreference } from "../lib/use-preference";
import { priceKey, pricesOf } from "../lib/region-prices";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, Difference, StoreLink, TaxNote, VsUs, YearlySaving, converted } from "@/components/app-prices";
import { signedPercent, taxRange } from "../../shared/app-store-meta";
import type { ChangesResponse } from "../../shared/price-history";
import { useApi } from "../lib/use-api";
import {
  APP_BRAND,
  REASON_NAMES,
  useCurrency,
  usePageMeta,
  useRegionDetail,
  useRegions,
} from "../lib/app-store";
import { NotFound } from "./store-not-found";
import { useNarrow } from "../lib/use-media";
import { PriceCard } from "@/components/price-card";
import { regionFlag } from "../../shared/region-flag";
import type { RegionsResponse } from "../../shared/app-prices";
import { PAYMENT_SOURCE, paymentMethods, paymentText } from "../../shared/payment-methods";
import "./app-store.css";

const zh = {
  priced: (apps: number, plans: number) => `${apps} 款应用 · ${plans} 个套餐有价格`,
  none: "暂无可比较价格",
  middle: (pct: string) => `比美区 ${pct}`,
  overall: "整体哪个区最便宜？",
  overallCaption: "取每个地区所有可比套餐相对美区差价的中位数，从低到高列前 5 个。每个套餐的最低价可能在别的地区，具体以套餐页为准。",
  lowestIn: (n: number) => (n ? `${n} 个套餐全球最低` : "没有套餐是全球最低"),
  exclTax: " · 标价不含税",
  loadingRegions: "正在读取地区…",
  loading: "正在读取价格…",
  other: "其他",
  byRegion: "按地区",
  title: "按地区查看 App Store 价格",
  intro: (n: number, apps: string) => `${n} 个地区，选择 Apple 账户所在地区，查看 ${apps} 各套餐的本币标价和全球排名。`,
  map: "用价格地图看各地区相对美区的价格",
  regionTitle: (region: string) => `${region} App Store AI 订阅价格`,
  meta: (currency: string, area: string, at: string) =>
    `币种 ${currency}${area ? ` · ${area}` : ""} · 采集于 ${at}。排名是该套餐在全部可比地区中从便宜到贵的位置。`,
  tax: (region: string, note: string, range: string | null) =>
    `${region} App Store 的标价不含税：${note}。${range ? `下方按 ${range} 估算含税价区间，仅供参考。` : "各地税率不同，本站不估算含税价。"}`,
  taxSource: "税率来源",
  paySource: "Apple 官方列表",
  guide: "购买教程",
  storePage: (region: string) => `${region} App Store 页面`,
  notOffered: (region: string, app: string) => `${region}的 App Store 未上架 ${app}。`,
  failed: "最近一次采集失败，暂无可比较价格。",
  unchecked: "尚未采集这个地区。",
  noPrice: "暂无价格",
  rank: (rank: number, total: number) => `第 ${rank} / ${total}`,
  last: (price: string, at: string) => `最后看到 ${price}（${at}）`,
  against: (region: string) => `相对${region}`,
  between: (from: string, to: string) => `${from} 至 ${to}（各应用采集时间不同）`,
  deals: "差得最多的：",
  changes: "这个地区最近的调价",
  allChanges: "全部调价",
  compared: (region: string, cheaper: number, total: number) =>
    total ? `${total} 个套餐两地都有价格，这里有 ${cheaper} 个比${region}便宜。` : `和${region}没有可以对比的套餐。`,
};
const en: typeof zh = {
  priced: (apps: number, plans: number) => `${apps} apps · ${plans} plans with a price`,
  none: "No comparable price",
  middle: (pct: string) => `${pct} vs US`,
  overall: "Which region is cheapest overall?",
  overallCaption: "The middle difference from the US over every comparable plan of a region, lowest five first. A single plan can be cheaper elsewhere; see its own page.",
  lowestIn: (n: number) => (n ? `lowest worldwide for ${n} ${n === 1 ? "plan" : "plans"}` : "no plan is lowest worldwide here"),
  exclTax: " · list prices exclude tax",
  loadingRegions: "Loading regions…",
  loading: "Loading prices…",
  other: "Other",
  byRegion: "By region",
  title: "App Store prices by region",
  intro: (n: number, apps: string) =>
    `${n} regions. Pick the region of your Apple Account to see the local list prices and global ranks of every ${apps} plan.`,
  map: "See every region against the US on the price map",
  regionTitle: (region: string) => `AI subscription prices in the ${region} App Store`,
  meta: (currency: string, area: string, at: string) =>
    `Currency ${currency}${area ? ` · ${area}` : ""} · collected ${at}. The rank is the plan's position among all comparable regions, cheapest first.`,
  tax: (region: string, note: string, range: string | null) =>
    `App Store list prices in ${region} exclude tax: ${note}. ${range ? `An estimated range with tax from ${range} is shown below, for reference only. ` : "Rates vary, so this site does not estimate the price with tax. "}`,
  taxSource: "Tax rate source",
  paySource: "Apple's list",
  guide: "How to buy",
  storePage: (region: string) => `${region} App Store page`,
  notOffered: (region: string, app: string) => `The ${region} App Store does not offer ${app}.`,
  failed: "The last collection failed; no comparable price yet.",
  unchecked: "This region has not been collected yet.",
  noPrice: "No price",
  rank: (rank: number, total: number) => `${rank} of ${total}`,
  last: (price: string, at: string) => ` · last seen ${price} (${at})`,
  against: (region: string) => `vs ${region}`,
  between: (from: string, to: string) => `${from} to ${to} (apps are collected separately)`,
  deals: " Biggest gaps: ",
  changes: "Recent price changes in this region",
  allChanges: "All changes",
  compared: (region: string, cheaper: number, total: number) =>
    total ? `${total} plans have a price in both regions; ${cheaper} of them ${cheaper === 1 ? "is" : "are"} cheaper here (compared with ${region}).` : `No plan can be compared with ${region}.`,
};
const TEXT: Dict<typeof zh> = { zh, en };

function RegionCard({ region: r }: { region: RegionsResponse["regions"][number] }) {
  const t = useText(TEXT);
  return (
    <Link href={`/regions/${r.code}`} className="store-region-card" data-empty={r.plans === 0 || undefined}>
      <b>{r.name}</b>
      <small>{r.currency}</small>
      <span>{r.plans ? t.priced(r.apps, r.plans) : t.none}</span>
      {r.vs_us !== null && (
        <span className="store-delta" data-tone={r.vs_us < 0 ? "cheaper" : r.vs_us > 0 ? "pricier" : undefined}>
          {t.middle(signedPercent(r.vs_us))}
        </span>
      )}
    </Link>
  );
}

export function StoreRegions() {
  const t = useText(TEXT);
  const { data, error, retry } = useRegions();
  usePageMeta(data ? regionsMeta(data, LANG) : null);
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label={t.loadingRegions} />;
  const ranked = regionsByPrice(data);
  const groups = [
    ...AREAS.map((area) => [AREA_LABELS[area], data.regions.filter((r) => r.area === area)] as const),
    [t.other, data.regions.filter((r) => !r.area)] as const,
  ].filter(([, items]) => items.length);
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
        <Link href="/map" className="store-link">
          {t.map}
        </Link>
      </div>
      {ranked.length > 0 && (
        <section className="store-panel region-overall">
          <h2>{t.overall}</h2>
          <p className="store-caption">{t.overallCaption}</p>
          <ol>
            {ranked.slice(0, 5).map((r) => (
              <li key={r.code}>
                <Link href={`/regions/${r.code}`}>{r.name}</Link>
                <b className="store-delta" data-tone={r.vs_us! < 0 ? "cheaper" : r.vs_us! > 0 ? "pricier" : undefined}>
                  {t.middle(signedPercent(r.vs_us!))}
                </b>
                <small>
                  {t.lowestIn(r.lowest)}
                  {r.tax && t.exclTax}
                </small>
              </li>
            ))}
          </ol>
        </section>
      )}
      {groups.map(([label, items]) => (
        <section className="store-section" key={label}>
          <h2>{label}</h2>
          <div className="store-region-grid">
            {items.map((r) => (
              <RegionCard key={r.code} region={r} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

/** The newest recorded price changes of one region; nothing when there are none. */
function RegionChanges({ code }: { code: string }) {
  const t = useText(TEXT);
  const { data } = useApi<ChangesResponse>("/api/changes");
  const changes = (data?.changes ?? []).filter((c) => c.code === code);
  if (!changes.length) return null;
  return (
    <section className="store-panel region-changes">
      <div className="store-panel-head">
        <h2>{t.changes}</h2>
        <Link href={`/changes?region=${code}`} className="store-link">
          {t.allChanges}
        </Link>
      </div>
      <ul>
        {changes.slice(0, 3).map((c) => (
          <li key={`${c.app.id}/${c.plan.id}/${c.at}`}>
            <Link href={`/apps/${c.app.id}/${c.plan.id}`}>{planName(c.plan)}</Link>
            <span>
              {c.from.display_price} → {c.to.display_price}
            </span>
            <span className="store-delta" data-tone={c.pct < 0 ? "cheaper" : "pricier"}>
              {signedPercent(c.pct)}
            </span>
            <time dateTime={c.at}>{beijingTime(c.at)}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StoreRegion({ code }: { code: string }) {
  const t = useText(TEXT);
  const { data, error, retry } = useRegionDetail(code);
  const [currency, setCurrency] = useCurrency();
  const [saved, setBase] = usePreference("bijia-region", "us");
  // A region is not compared with itself; the US stands in.
  const baseCode = saved === code ? "us" : saved;
  const regions = useRegions();
  const reference = useRegionDetail(baseCode);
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
  // The US difference comes with every price; another region's prices are read separately.
  const other = baseCode !== "us" && baseCode !== code && reference.data ? reference.data.region : null;
  const basePrices = pricesOf(baseCode !== code ? reference.data : null);
  const here = [...pricesOf(data)].filter(([key]) => basePrices.has(key));
  const cheaper = here.filter(([key, price]) => price.cny < basePrices.get(key)!.cny).length;
  // The plans with the biggest percentage gap, when it is large enough to mention.
  const deals = data.apps
    .flatMap(({ app, plans }) =>
      plans.flatMap(({ plan, price }) => {
        const base = basePrices.get(priceKey(app.id, plan.id));
        const pct = price && base ? Math.round((1 - price.cny / base.cny) * 100) : 0;
        return pct >= 5 ? [{ app, plan, pct }] : [];
      }),
    )
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);
  // Apps can be collected on different days; the page says so instead of using the snapshot's time.
  const seen = data.apps
    .flatMap(({ plans }) => plans.flatMap(({ price, last }) => price?.observed_at ?? last?.observed_at ?? []))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  const [first, latest] = [seen[0] ?? data.collected_at, seen[seen.length - 1] ?? data.collected_at].map(beijingTime);
  const observed = first.slice(0, 10) === latest.slice(0, 10) ? latest : t.between(first.slice(0, 10), latest.slice(0, 10));
  const lastSeen = (last: { display_price: string; observed_at: string } | null) =>
    last && <> {t.last(last.display_price, beijingTime(last.observed_at))}</>;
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
        <p>{t.meta(region.currency, region.area ? AREA_LABELS[region.area] : "", observed)}</p>
        {region.tax && (
          <p className="store-tax-notice">
            {t.tax(region.name, region.tax.note, taxRange(region.tax))}
            <StoreLink href={region.tax.source}>{t.taxSource}</StoreLink>
          </p>
        )}
        {paymentMethods(region.code) && (
          <p className="store-tax-notice">
            {paymentText(region.code, region.name, LANG)} <StoreLink href={PAYMENT_SOURCE[LANG]}>{t.paySource}</StoreLink>{" "}
            <Link href="/guide" className="store-link">
              {t.guide}
            </Link>
          </p>
        )}
        <div className="store-toolbar">
          {regions.data && (
            <RegionPicker regions={regions.data.regions.filter((r) => r.code !== code)} code={baseCode} onChange={setBase} />
          )}
          <CurrencyToggle value={currency} onChange={setCurrency} />
        </div>
        {reference.data && baseCode !== code && (
          <p>
            {t.compared(reference.data.region.name, cheaper, here.length)}
            {deals.length > 0 && t.deals}
            {deals.map(({ app, plan, pct }, i) => (
              <span key={`${app.id}/${plan.id}`}>
                {i > 0 && LIST_SEP}
                <Link href={`/apps/${app.id}/${plan.id}`} className="store-link">
                  {planName(plan)}
                </Link>{" "}
                -{pct}%
              </span>
            ))}
          </p>
        )}
      </div>
      <RegionChanges code={code} />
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
              {plans.map(({ plan, price, total, reason, last }) => (
                <li key={plan.id}>
                  {price ? (
                    <PriceCard
                      price={price}
                      currency={currency}
                      total={total}
                      meta={
                        other && (
                          <span>
                            {t.against(other.name)} <Difference price={price} base={basePrices.get(priceKey(app.id, plan.id))} />
                          </span>
                        )
                      }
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
                      <span className="store-none">{reason ? REASON_NAMES[reason] : t.noPrice}{lastSeen(last)}</span>
                    </article>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="store-region-plans">
              {plans.map(({ plan, price, total, reason, last }) => (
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
                      {other ? (
                        <Difference price={price} base={basePrices.get(priceKey(app.id, plan.id))} />
                      ) : (
                        <VsUs price={price} />
                      )}
                      <span className="store-rank-of" data-mark={price.mark ?? undefined}>
                        {t.rank(price.rank, total)}
                        <i aria-hidden="true" style={{ width: `${(price.rank / Math.max(total, 1)) * 100}%` }} />
                      </span>
                    </>
                  ) : (
                    <span className="store-none">{reason ? REASON_NAMES[reason] : t.noPrice}{lastSeen(last)}</span>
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
