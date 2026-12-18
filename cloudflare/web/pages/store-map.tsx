import * as React from "react";
import { MapPin } from "lucide-react";
import type { AppDetailResponse, AppsResponse, PlanBoard, RankedPrice } from "../../shared/app-prices";
import { REASON_NAMES, beijingTime, dollars, money, planName, selectedBoard, yuan } from "../../shared/app-store-meta";
import {
  MAP_BANDS,
  MAP_PATH,
  mapCells,
  mapIndexMeta,
  mapMeta,
  mapPath,
  vsUsText,
  type MapCell,
} from "../../shared/price-map";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { usePreference } from "@/components/region-picker";
import { CurrencyToggle, StoreLink, TaxNote, converted } from "@/components/app-prices";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { APP_BRAND, useAppDetail, useApps, useCurrency, usePageMeta, type Currency } from "../lib/app-store";
import { navigate } from "../lib/navigation";
import { NotFound } from "./store-not-found";
import "./app-store.css";
import "./price-map.css";

const WorldMap = React.lazy(() => import("@/components/world-map"));

const Time = ({ at }: { at: string }) => <time dateTime={at}>{beijingTime(at)}</time>;
const nameOf = (cell: MapCell) => (cell.kind === "priced" ? cell.price.name : cell.excluded.name);

/** /map shows the first app's featured plan; /map/{app} and /map/{app}/{plan} pick one. */
export function StoreMap({ app, plan }: { app?: string; plan?: string }) {
  const apps = useApps();
  const id = app ?? apps.data?.apps[0]?.id;
  if (!id)
    return apps.error ? (
      <RequestError message={apps.error} retry={apps.retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格地图…" />
    );
  return <MapView key={id} app={id} plan={plan} index={!app} apps={apps.data} />;
}

function MapView({
  app,
  plan,
  index,
  apps,
}: {
  app: string;
  plan?: string;
  index: boolean;
  apps: AppsResponse | null;
}) {
  const { data, error, retry } = useAppDetail(app);
  const board = data ? selectedBoard(data, plan) : null;
  usePageMeta(data && board ? (index ? mapIndexMeta() : mapMeta(data, plan)) : null);
  if (!data)
    return error === "没有这个应用" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格地图…" />
    );
  if (!board) return <NotFound />;
  return <MapBody data={data} board={board} apps={apps} />;
}

function MapBody({ data, board, apps }: { data: AppDetailResponse; board: PlanBoard; apps: AppsResponse | null }) {
  const [currency, setCurrency] = useCurrency();
  const [home] = usePreference("bijia-region", "us");
  const [selected, setSelected] = React.useState<string | null>(home);
  const detailRef = React.useRef<HTMLDivElement>(null);
  const list = React.useMemo(() => mapCells(board), [board]);
  const cells = React.useMemo(() => new Map(list.map((c) => [c.code, c])), [list]);
  const current = selected ? cells.get(selected) : undefined;
  const name = planName(board.plan);
  const priced = list.flatMap((c) => (c.kind === "priced" ? [c] : []));
  const unavailable = list.filter((c) => c.kind === "unavailable");
  const none = list.filter((c) => c.kind === "none");
  const appList = apps?.apps ?? [{ id: data.app.id, name: data.app.name }];

  const pick = (code: string, reveal = false) => {
    setSelected(code);
    if (reveal) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const label = (code: string) => {
    const cell = cells.get(code);
    if (!cell) return code;
    return cell.kind === "priced"
      ? `${cell.price.name}：${cell.price.display_price}，${vsUsText(cell.price)}`
      : `${cell.excluded.name}：${REASON_NAMES[cell.excluded.reason]}`;
  };

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        <Link href={MAP_PATH}>价格地图</Link>
        <span>/</span>
        {name}
      </div>
      <div className="catalog-page-title">
        <h1>{name} 地区价格地图</h1>
        <p>
          按各地区 App Store 标价折算后相对美区的高低着色，只用近 {data.stale_days}{" "}
          天采集成功的价格；悬停或点击地区查看本币原价、折算价和采集时间。
        </p>
      </div>

      <div className="store-toolbar map-controls">
        <Select value={data.app.id} onValueChange={(id) => navigate(mapPath(id))}>
          <SelectTrigger aria-label="选择 App" size="sm" className="map-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {appList.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                <BrandIcon category={APP_BRAND[a.id]} size={16} />
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={board.plan.id} onValueChange={(id) => navigate(mapPath(data.app.id, id))}>
          <SelectTrigger aria-label="选择套餐" size="sm" className="map-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {data.plans.map(({ plan }) => (
              <SelectItem key={plan.id} value={plan.id}>
                {planName(plan)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </div>

      <section className="store-panel map-panel">
        <p className="map-baseline">
          {board.us ? (
            <>
              对比基准：美区 <strong>{board.us.display_price}</strong>
              {board.us.tax && "（不含税）"}，约 {converted(board.us, currency)}，采集于{" "}
              <Time at={board.us.observed_at} />
            </>
          ) : (
            <>美区暂无可比价格，地图不按相对美区着色，只标出哪些地区有价格。</>
          )}
        </p>
        <React.Suspense fallback={<div className="map-canvas map-loading" role="status" aria-label="正在载入地图" />}>
          <WorldMap
            cells={cells}
            selected={selected}
            onSelect={(code) => pick(code)}
            label={label}
            tip={(code) => <RegionTip cell={cells.get(code)} currency={currency} />}
          />
        </React.Suspense>
        <ul className="map-legend" aria-label="图例">
          {board.us &&
            MAP_BANDS.map((b) => (
              <li key={b.id}>
                <i data-kind="priced" data-band={b.id} aria-hidden="true" />
                {b.label}
              </li>
            ))}
          {!board.us && (
            <li>
              <i data-kind="priced" aria-hidden="true" />
              有可比价格
            </li>
          )}
          <li>
            <i data-kind="unavailable" aria-hidden="true" />
            App Store 未上架
          </li>
          <li>
            <i data-kind="none" aria-hidden="true" />
            暂无可比价格
          </li>
          <li>
            <i data-kind="land" aria-hidden="true" />
            未收录地区
          </li>
        </ul>
        <div className="map-detail" ref={detailRef} aria-live="polite">
          {current ? (
            <RegionDetail cell={current} currency={currency} board={board} app={data.app.name} />
          ) : (
            <p className="store-caption">
              <MapPin size={14} aria-hidden="true" /> 点击地图上的地区查看详情。
            </p>
          )}
        </div>
      </section>

      <section className="store-section">
        <h2>相对美区从便宜到贵</h2>
        <p className="store-caption">{priced.length} 个地区有可比价格，按折算价从低到高；点一下在地图上查看。</p>
        <ul className="map-list">
          {priced.map((c) => (
            <li key={c.code}>
              <button type="button" aria-pressed={selected === c.code} onClick={() => pick(c.code, true)}>
                <i data-kind="priced" data-band={c.band ?? undefined} aria-hidden="true" />
                <span className="map-list-name">{c.price.name}</span>
                <span className="map-list-vs">
                  {c.code === "us" ? "基准" : vsUsText(c.price).replace("比美区", "")}
                </span>
                <span className="map-list-price">{converted(c.price, currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {(unavailable.length > 0 || none.length > 0) && (
        <section className="store-section">
          <h2>未上架与暂无可比价格</h2>
          <p className="store-caption">这些地区不着色，也不参与比较；缺价、待核对、过期和采集失败都不猜测价格。</p>
          <ul className="map-list" data-muted>
            {[...unavailable, ...none].map((c) => (
              <li key={c.code}>
                <button type="button" aria-pressed={selected === c.code} onClick={() => pick(c.code, true)}>
                  <i data-kind={c.kind} aria-hidden="true" />
                  <span className="map-list-name">{nameOf(c)}</span>
                  <span className="map-list-vs">{c.kind === "priced" ? "" : REASON_NAMES[c.excluded.reason]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="store-caption">
        折算使用 {data.fx.source} 汇率（{data.fx.updated_at}
        ），仅作比较；美国、加拿大的标价不含税，比较按标价计算。完整排行见{" "}
        <Link href={`/apps/${data.app.id}/${board.plan.id}`}>{name} 价格排行</Link> ·{" "}
        <Link href="/about">数据说明</Link> · 地图数据：Natural Earth（公有领域）
      </p>
    </>
  );
}

function amount(price: RankedPrice, currency: Currency) {
  return currency === "USD"
    ? `${dollars(price.usd)} · ${yuan(price.cny)}`
    : `${yuan(price.cny)} · ${dollars(price.usd)}`;
}

function RegionTip({ cell, currency }: { cell: MapCell | undefined; currency: Currency }) {
  if (!cell) return null;
  if (cell.kind !== "priced")
    return (
      <>
        <strong>{cell.excluded.name}</strong>
        <span>{REASON_NAMES[cell.excluded.reason]}</span>
        {cell.excluded.observed_at && (
          <small>
            上次价格观察于 <Time at={cell.excluded.observed_at} />
          </small>
        )}
      </>
    );
  const p = cell.price;
  return (
    <>
      <strong>{p.name}</strong>
      <span className="map-tip-price">
        {p.display_price}
        {p.tax && " · 不含税"}
      </span>
      <span>约 {converted(p, currency)}</span>
      <span data-band={cell.band ?? undefined} className="map-tip-vs">
        {vsUsText(p)}
      </span>
      <small>
        采集于 <Time at={p.observed_at} />
      </small>
    </>
  );
}

function RegionDetail({
  cell,
  currency,
  board,
  app,
}: {
  cell: MapCell;
  currency: Currency;
  board: PlanBoard;
  app: string;
}) {
  if (cell.kind !== "priced") {
    const r = cell.excluded;
    return (
      <div className="map-card" data-kind={cell.kind}>
        <h3>
          <Link href={`/regions/${r.code}`}>{r.name}</Link>
          <small>{r.currency}</small>
        </h3>
        <p>
          {cell.kind === "unavailable"
            ? `${r.name} App Store 未上架 ${app}。`
            : `${REASON_NAMES[r.reason]}，不参与比较。`}
          {r.observed_at && (
            <>
              上次价格观察于 <Time at={r.observed_at} />
              ，已不作比较。
            </>
          )}
        </p>
      </div>
    );
  }
  const p = cell.price;
  return (
    <div className="map-card" data-kind="priced">
      <h3>
        <Link href={`/regions/${p.code}`}>{p.name}</Link>
        <small>{p.currency}</small>
      </h3>
      <dl>
        <div>
          <dt>本币原价</dt>
          <dd>
            <strong>{p.display_price}</strong>
            {p.tax && <TaxNote price={p} currency={currency} />}
          </dd>
        </div>
        <div>
          <dt>折算</dt>
          <dd>{amount(p, currency)}</dd>
        </div>
        <div>
          <dt>相对美区</dt>
          <dd className="map-tip-vs" data-band={cell.band ?? undefined}>
            {vsUsText(p)}
            {board.us && p.code !== "us" && (
              <small> （美区约 {money(currency === "USD" ? board.us.usd : board.us.cny, currency)}）</small>
            )}
          </dd>
        </div>
        <div>
          <dt>全球排名</dt>
          <dd>
            第 {p.rank} / {board.prices.length}
          </dd>
        </div>
        <div>
          <dt>采集时间</dt>
          <dd>
            <Time at={p.observed_at} />
          </dd>
        </div>
      </dl>
      <p className="map-card-links">
        <StoreLink href={p.source_url}>App Store 页面</StoreLink>
        <Link href={`/regions/${p.code}`}>{p.name}全部价格</Link>
      </p>
    </div>
  );
}
