import * as React from "react";
import { MapPin } from "lucide-react";
import type { AppDetailResponse, AppsResponse, PlanBoard, RankedPrice } from "../../shared/app-prices";
import { dollars, money, selectedBoard, yuan } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import {
  BAND_LABELS,
  MAP_BANDS,
  MAP_PATH,
  mapCells,
  mapIndexMeta,
  mapMeta,
  mapPath,
  vsUsText as vsUsTextIn,
  type MapCell,
} from "../../shared/price-map";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { usePreference } from "@/components/region-picker";
import { CurrencyToggle, StoreLink, TaxNote, converted } from "@/components/app-prices";
import { TileMap } from "@/components/tile-map";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { APP_BRAND, REASON_NAMES, useAppDetail, useApps, useCurrency, usePageMeta, type Currency } from "../lib/app-store";
import { navigate } from "../lib/navigation";
import { NotFound } from "./store-not-found";
import "./app-store.css";
import "./price-map.css";

const vsUsText = (price: RankedPrice) => vsUsTextIn(price, LANG);

const zh = {
  loading: "正在读取价格地图…",
  crumb: "价格地图",
  title: (plan: string) => `${plan} 地区价格地图`,
  intro: (days: number) =>
    `按各地区 App Store 标价折算后相对美区的高低着色，只用近 ${days} 天采集成功的价格；悬停或点击方块查看本币原价、折算价和采集时间。`,
  chooseApp: "选择 App",
  choosePlan: "选择套餐",
  baseline: "对比基准：美区 ",
  exclTax: "（不含税）",
  about: (amount: string) => `，约 ${amount}，采集于 `,
  noUs: "美区暂无可比价格，地图不按相对美区着色，只标出哪些地区有价格。",
  legend: "图例",
  priced: "有可比价格",
  unavailable: "App Store 未上架",
  none: "暂无可比价格",
  hint: "点击方块查看地区详情。每个已登记地区一个等大方块，按大洲大致排布，不表示面积、位置或边界。",
  listTitle: "相对美区从便宜到贵",
  listCaption: (n: number) => `${n} 个地区有可比价格，按折算价从低到高；点一下在地图上查看。`,
  base: "基准",
  shortVs: (text: string) => text.replace("比美区", ""),
  missingTitle: "未上架与暂无可比价格",
  missingCaption: "这些地区不着色，也不参与比较；缺价、待核对、过期和采集失败都不猜测价格。",
  footBefore: (source: string, updated: string) =>
    `折算使用 ${source} 汇率（${updated}），仅作比较；美国、加拿大的标价不含税，比较按标价计算。完整排行见 `,
  ranking: (plan: string) => `${plan} 价格排行`,
  aboutData: "数据说明",
  lastObserved: "上次价格观察于 ",
  approx: (amount: string) => `约 ${amount}`,
  exclTaxShort: " · 不含税",
  collected: "采集于 ",
  notOffered: (region: string, app: string) => `${region} App Store 未上架 ${app}。`,
  notCompared: (reason: string) => `${reason}，不参与比较。`,
  noLonger: "，已不作比较。",
  local: "本币原价",
  converted: "折算",
  vsUs: "相对美区",
  usAbout: (amount: string) => ` （美区约 ${amount}）`,
  rank: "全球排名",
  rankOf: (rank: number, total: number) => `第 ${rank} / ${total}`,
  time: "采集时间",
  storePage: "App Store 页面",
  allPrices: (region: string) => `${region}全部价格`,
};
const en: typeof zh = {
  loading: "Loading the price map…",
  crumb: "Price map",
  title: (plan: string) => `${plan} price map by region`,
  intro: (days: number) =>
    `Regions are coloured by their converted App Store list price against the US, using only prices collected in the last ${days} days; hover or tap a tile for the local list price, conversions and collection time.`,
  chooseApp: "Choose an app",
  choosePlan: "Choose a plan",
  baseline: "Baseline: US ",
  exclTax: " (excl. tax)",
  about: (amount: string) => `, about ${amount}, collected `,
  noUs: "There is no comparable US price, so the map is not coloured against the US; it only shows which regions have a price.",
  legend: "Legend",
  priced: "Comparable price",
  unavailable: "Not offered in the App Store",
  none: "No comparable price",
  hint: "Tap a tile for the region's details. Every registered region is one equal tile, roughly grouped by continent; tiles do not show area, position or borders.",
  listTitle: "Cheapest to dearest against the US",
  listCaption: (n: number) => `${n} regions have a comparable price, cheapest first by converted price; tap one to see it on the map.`,
  base: "baseline",
  shortVs: (text: string) => text.replace(" than the US", ""),
  missingTitle: "Not offered and without a comparable price",
  missingCaption: "These regions are not coloured or compared; missing, unverified, stale and failed prices are never guessed.",
  footBefore: (source: string, updated: string) =>
    `Conversions use ${source} exchange rates (${updated}), for comparison only; US and Canadian list prices exclude tax and are compared as listed. Full ranking: `,
  ranking: (plan: string) => `${plan} price ranking`,
  aboutData: "About the data",
  lastObserved: "Last price observed ",
  approx: (amount: string) => `about ${amount}`,
  exclTaxShort: " · excl. tax",
  collected: "Collected ",
  notOffered: (region: string, app: string) => `The ${region} App Store does not offer ${app}.`,
  notCompared: (reason: string) => `${reason}; not compared. `,
  noLonger: "; no longer compared.",
  local: "Local list price",
  converted: "Converted",
  vsUs: "vs US",
  usAbout: (amount: string) => ` (US about ${amount})`,
  rank: "Global rank",
  rankOf: (rank: number, total: number) => `${rank} of ${total}`,
  time: "Collected",
  storePage: "App Store page",
  allPrices: (region: string) => `All prices in ${region}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

const Time = ({ at }: { at: string }) => <time dateTime={at}>{beijingTime(at)}</time>;
const nameOf = (cell: MapCell) => (cell.kind === "priced" ? cell.price.name : cell.excluded.name);

/** /map shows the first app's featured plan; /map/{app} and /map/{app}/{plan} pick one. */
export function StoreMap({ app, plan }: { app?: string; plan?: string }) {
  const t = useText(TEXT);
  const apps = useApps();
  const id = app ?? apps.data?.apps[0]?.id;
  if (!id)
    return apps.error ? (
      <RequestError message={apps.error} retry={apps.retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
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
  const t = useText(TEXT);
  const { data, error, retry } = useAppDetail(app);
  const board = data ? selectedBoard(data, plan) : null;
  usePageMeta(data && board ? (index ? mapIndexMeta(LANG) : mapMeta(data, plan, LANG)) : null);
  if (!data)
    return error === "没有这个应用" ? (
      <NotFound />
    ) : error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );
  if (!board) return <NotFound />;
  return <MapBody data={data} board={board} apps={apps} />;
}

function MapBody({ data, board, apps }: { data: AppDetailResponse; board: PlanBoard; apps: AppsResponse | null }) {
  const t = useText(TEXT);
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
      ? LANG === "en"
        ? `${cell.price.name}: ${cell.price.display_price}, ${vsUsText(cell.price)}`
        : `${cell.price.name}：${cell.price.display_price}，${vsUsText(cell.price)}`
      : `${cell.excluded.name}${LANG === "en" ? ": " : "："}${REASON_NAMES[cell.excluded.reason]}`;
  };

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        <Link href={MAP_PATH}>{t.crumb}</Link>
        <span>/</span>
        {name}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title(name)}</h1>
        <p>{t.intro(data.stale_days)}</p>
      </div>

      <div className="store-toolbar map-controls">
        <Select value={data.app.id} onValueChange={(id) => navigate(mapPath(id))}>
          <SelectTrigger aria-label={t.chooseApp} size="sm" className="map-select">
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
          <SelectTrigger aria-label={t.choosePlan} size="sm" className="map-select">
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
              {t.baseline}
              <strong>{board.us.display_price}</strong>
              {board.us.tax && t.exclTax}
              {t.about(converted(board.us, currency))}
              <Time at={board.us.observed_at} />
            </>
          ) : (
            <>{t.noUs}</>
          )}
        </p>
        <TileMap
          cells={cells}
          selected={selected}
          onSelect={(code) => pick(code)}
          label={label}
          tip={(code) => <RegionTip cell={cells.get(code)} currency={currency} />}
        />
        <ul className="map-legend" aria-label={t.legend}>
          {board.us &&
            MAP_BANDS.map((b) => (
              <li key={b.id}>
                <i data-kind="priced" data-band={b.id} aria-hidden="true" />
                {BAND_LABELS[LANG][b.id]}
              </li>
            ))}
          {!board.us && (
            <li>
              <i data-kind="priced" aria-hidden="true" />
              {t.priced}
            </li>
          )}
          <li>
            <i data-kind="unavailable" aria-hidden="true" />
            {t.unavailable}
          </li>
          <li>
            <i data-kind="none" aria-hidden="true" />
            {t.none}
          </li>
        </ul>
        <div className="map-detail" ref={detailRef} aria-live="polite">
          {current ? (
            <RegionDetail cell={current} currency={currency} board={board} app={data.app.name} />
          ) : (
            <p className="store-caption">
              <MapPin size={14} aria-hidden="true" /> {t.hint}
            </p>
          )}
        </div>
      </section>

      <section className="store-section">
        <h2>{t.listTitle}</h2>
        <p className="store-caption">{t.listCaption(priced.length)}</p>
        <ul className="map-list">
          {priced.map((c) => (
            <li key={c.code}>
              <button type="button" aria-pressed={selected === c.code} onClick={() => pick(c.code, true)}>
                <i data-kind="priced" data-band={c.band ?? undefined} aria-hidden="true" />
                <span className="map-list-name">{c.price.name}</span>
                <span className="map-list-vs">
                  {c.code === "us" ? t.base : t.shortVs(vsUsText(c.price))}
                </span>
                <span className="map-list-price">{converted(c.price, currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {(unavailable.length > 0 || none.length > 0) && (
        <section className="store-section">
          <h2>{t.missingTitle}</h2>
          <p className="store-caption">{t.missingCaption}</p>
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
        {t.footBefore(data.fx.source, data.fx.updated_at)}
        <Link href={`/apps/${data.app.id}/${board.plan.id}`}>{t.ranking(name)}</Link> ·{" "}
        <Link href="/about">{t.aboutData}</Link>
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
  const t = useText(TEXT);
  if (!cell) return null;
  if (cell.kind !== "priced")
    return (
      <>
        <strong>{cell.excluded.name}</strong>
        <span>{REASON_NAMES[cell.excluded.reason]}</span>
        {cell.excluded.observed_at && (
          <small>
            {t.lastObserved}
            <Time at={cell.excluded.observed_at} />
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
        {p.tax && t.exclTaxShort}
      </span>
      <span>{t.approx(converted(p, currency))}</span>
      <span data-band={cell.band ?? undefined} className="map-tip-vs">
        {vsUsText(p)}
      </span>
      <small>
        {t.collected}
        <Time at={p.observed_at} />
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
  const t = useText(TEXT);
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
            ? t.notOffered(r.name, app)
            : t.notCompared(REASON_NAMES[r.reason])}
          {r.observed_at && (
            <>
              {t.lastObserved}
              <Time at={r.observed_at} />
              {t.noLonger}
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
          <dt>{t.local}</dt>
          <dd>
            <strong>{p.display_price}</strong>
            {p.tax && <TaxNote price={p} currency={currency} />}
          </dd>
        </div>
        <div>
          <dt>{t.converted}</dt>
          <dd>{amount(p, currency)}</dd>
        </div>
        <div>
          <dt>{t.vsUs}</dt>
          <dd className="map-tip-vs" data-band={cell.band ?? undefined}>
            {vsUsText(p)}
            {board.us && p.code !== "us" && (
              <small>{t.usAbout(money(currency === "USD" ? board.us.usd : board.us.cny, currency))}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>{t.rank}</dt>
          <dd>{t.rankOf(p.rank, board.prices.length)}</dd>
        </div>
        <div>
          <dt>{t.time}</dt>
          <dd>
            <Time at={p.observed_at} />
          </dd>
        </div>
      </dl>
      <p className="map-card-links">
        <StoreLink href={p.source_url}>{t.storePage}</StoreLink>
        <Link href={`/regions/${p.code}`}>{t.allPrices(p.name)}</Link>
      </p>
    </div>
  );
}
