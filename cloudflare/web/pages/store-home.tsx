import { RegionPicker, usePreference } from "@/components/region-picker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ArrowRight, Layers, LayoutGrid, List } from "lucide-react";
import { AREAS, AREA_NAMES } from "../../shared/app-prices";
import { homeMeta, planName } from "../../shared/app-store-meta";
import { DEFAULT_TIER, TIERS, TIER_PLANS, findTier } from "../../shared/plan-tiers";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, converted } from "@/components/app-prices";
import { REASON_NAMES, APP_BRAND, useApps, useCurrency, usePageMeta, useRegions } from "../lib/app-store";
import { MyRegionsCheapest } from "@/components/my-regions";
import { useMyRegions } from "../lib/my-regions";
import "./app-store.css";

export function StoreHome() {
  const { data, error, retry } = useApps();
  const regions = useRegions();
  const [currency, setCurrency] = useCurrency();
  const [code, setCode] = usePreference("bijia-region", "us");
  const [layout, setLayout] = usePreference("bijia-layout", "cards");
  const { codes: mine } = useMyRegions();
  const options = regions.data?.regions ?? [];
  const region = options.find((r) => r.code === code) ?? options.find((r) => r.code === "us") ?? options[0];
  usePageMeta(homeMeta(data));
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格…" />
    );
  return (
    <>
      <div className="catalog-page-title store-hero">
        <h1>AI 订阅，哪个区最便宜？</h1>
        <p>
          对比 {data.apps.length} 款 AI 应用在 {data.regions} 个地区的 App Store 标价，仅展示近 {data.stale_days}{" "}
          天的有效价格。
        </p>
        <Link href={`/tiers/${DEFAULT_TIER}`} className="store-link">
          <Layers size={14} aria-hidden="true" />
          同档横向对比：{findTier(DEFAULT_TIER)?.name}档各家套餐在同一地区并排比价
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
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
          aria-label="首页布局"
        >
          <ToggleGroupItem value="cards" aria-label="卡片视图" title="卡片视图">
            <LayoutGrid size={15} />
          </ToggleGroupItem>
          <ToggleGroupItem value="list" aria-label="列表视图" title="列表视图">
            <List size={16} />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <MyRegionsCheapest
        rows={data.apps.flatMap((app) => (app.featured ? [{ app, board: app.featured }] : []))}
        currency={currency}
        title="你的地区里最便宜的"
        caption={`每款应用的主推套餐在你收藏的地区里最便宜的标价，按折算价从低到高；只比较近 ${data.stale_days} 天采集成功的价格。`}
      />
      <div className="store-apps" data-layout={layout}>
        {data.apps.map((app) => {
          const board = app.featured;
          const lowest = board?.lowest;
          const base = board?.prices.find((r) => r.code === (region?.code ?? code));
          const missing = board?.excluded.find((r) => r.code === (region?.code ?? code));
          const saving = base && lowest && base.cny > 0 ? Math.round((1 - lowest.cny / base.cny) * 100) : null;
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
                    <span>全球最低 · {lowest.name}</span>
                    <strong>{converted(lowest, currency)}</strong>
                    <small>
                      {lowest.display_price}
                      {lowest.tax && " · 不含税"}
                    </small>
                  </div>
                  <div>
                    <span>{base?.name ?? missing?.name ?? region?.name}标价</span>
                    <strong>{base ? converted(base, currency) : "—"}</strong>
                    <small>
                      {base
                        ? base.display_price + (base.tax ? " · 不含税" : "")
                        : missing
                          ? REASON_NAMES[missing.reason]
                          : "暂无可比价格"}
                    </small>
                  </div>
                  {saving !== null && (
                    <em>
                      {saving > 0 ? `可省 ${saving}%` : base?.cny === lowest.cny ? "已是最低" : "差价不足 1%"}
                    </em>
                  )}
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
                  {layout === "list" ? "全部套餐" : "全球排行"} <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </footer>
            </article>
          );
        })}
      </div>
      <section className="store-section">
        <h2>同档横向对比</h2>
        <p className="store-caption">把各家同一档位的套餐放在同一个地区并排比，再看每个套餐哪个区最便宜。</p>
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
                  {tier.name}档
                </b>
                <small>{names.length ? names.join(" · ") : tier.summary}</small>
                <span>
                  并排比较 <ArrowRight size={13} aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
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
                      <Link
                        key={r.code}
                        href={`/regions/${r.code}`}
                        data-empty={r.plans === 0 || undefined}
                        data-mine={mine.includes(r.code) || undefined}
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
