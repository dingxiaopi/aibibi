import { ArrowRight } from "lucide-react";
import { AREAS, AREA_NAMES } from "../../shared/app-prices";
import { APP_NAMES, homeMeta, planName } from "../../shared/app-store-meta";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, converted } from "@/components/app-prices";
import { APP_BRAND, useApps, useCurrency, usePageMeta, useRegions } from "../lib/app-store";
import "./app-store.css";

export function StoreHome() {
  const { data, error, retry } = useApps();
  const regions = useRegions();
  const [currency, setCurrency] = useCurrency();
  usePageMeta(homeMeta(data));
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label="正在读取价格…" />;
  return (
    <>
      <div className="catalog-page-title store-hero">
        <h1>AI 订阅哪个区的 App Store 最便宜？</h1>
        <p>
          对比 {APP_NAMES} 在 {data.regions} 个地区 App Store
          的订阅价格。本币标价按汇率折算，逐条保留采集时间，超过 {data.stale_days}{" "}
          天的价格不参与排行。
        </p>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>
      <div className="store-apps">
        {data.apps.map((app) => {
          const board = app.featured;
          const lowest = board?.lowest;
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
                  <span>{planName(board.plan)} 最低</span>
                  <strong>{converted(lowest, currency)}</strong>
                  <small>
                    {lowest.name} · {lowest.display_price}
                    {board.save_vs_us !== null && lowest.code !== "us" && (
                      <em data-tone="cheaper">比美区省 {board.save_vs_us}%</em>
                    )}
                  </small>
                </Link>
              ) : (
                <p className="store-empty">主推套餐暂无可比较价格。</p>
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
                        <small>暂无可比价格</small>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              <footer>
                <span>
                  {board ? `${board.prices.length} 个地区有价格` : ""}
                  {app.unavailable.length > 0 && ` · ${app.unavailable.map((r) => r.name).join("、")}未上架`}
                </span>
                <Link href={`/apps/${app.id}`}>
                  全球排行 <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </footer>
            </article>
          );
        })}
      </div>
      {regions.data && (
        <section className="store-section">
          <h2>按地区查看</h2>
          <p className="store-caption">看看你的 Apple 账户所在地区，每个应用各要多少钱。</p>
          <div className="store-area-grid">
            {AREAS.map((area) => {
              const items = regions.data!.regions.filter((r) => r.area === area);
              if (!items.length) return null;
              return (
                <div key={area}>
                  <h3>{AREA_NAMES[area]}</h3>
                  <div className="store-chips">
                    {items.map((r) => (
                      <Link key={r.code} href={`/regions/${r.code}`} data-empty={r.plans === 0 || undefined}>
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
