import * as React from "react";
import { ArrowRight, Rss } from "lucide-react";
import { changesMeta, money, signedPercent } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, pageHref, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { CHANGE_FEED_ITEMS, type ChangesResponse, type FeedChange } from "../../shared/price-history";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle } from "@/components/app-prices";
import { WeeklyCardButton } from "@/components/share-card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { APP_BRAND, useCurrency, usePageMeta, useRegions } from "../lib/app-store";
import { markSeen } from "../lib/seen-changes";
import { useApi } from "../lib/use-api";
import { useQueryParam } from "../lib/use-query-param";
import "./app-store.css";

type Direction = "all" | "down" | "up";
const DAY = 86_400_000;
const RECENT_DAYS = 30;
const PAGE_SIZE = 50;
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Calendar day in UTC+8 on the Chinese site and UTC on the English one, as observation times are shown. */
function dayLabel(iso: string) {
  const d = new Date(Date.parse(iso) + (LANG === "en" ? 0 : 8 * 3_600_000));
  return {
    key: d.toISOString().slice(0, 10),
    label:
      LANG === "en"
        ? `${WEEKDAYS_EN[d.getUTCDay()]}, ${MONTHS_EN[d.getUTCMonth()]} ${d.getUTCDate()}`
        : `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日 · 周${WEEKDAYS[d.getUTCDay()]}`,
  };
}

const zh = {
  loading: "正在读取价格动态…",
  title: "价格动态",
  intro: (at: string) => `各地区 App Store 的 AI 订阅调价记录，涨跌按本币标价计算，不受汇率影响。最近采集于 ${at}。`,
  since: (at: string) => `自 ${at} 开始记录，各地区价格还没有变化。`,
  none: "还没有价格记录。采集到第二次价格后，这里会列出每一次调价。",
  recent: (days: number) => `近 ${days} 天变动`,
  times: (n: string) => `${n} 次`,
  down: "降价",
  up: "涨价",
  direction: "涨跌",
  all: "全部",
  app: "应用",
  allApps: "全部应用",
  region: "地区",
  allRegions: "全部地区",
  rss: "RSS 订阅",
  rssFiltered: "订阅当前筛选的 RSS",
  noMatch: "没有符合条件的调价记录。",
  converted: (amount: string) => `折合 ${amount}`,
  more: (n: number) => `显示更多（还有 ${n} 条）`,
  foot: (source: string, updated: string) =>
    `每条记录对应一次实际采集到的标价变化，时间为原始观察时间；首次采集到的价格只作为基准，不算调价。折算使用 ${source} 当前汇率（${updated}），仅作参考。`,
  about: "数据说明",
};
const en: typeof zh = {
  loading: "Loading price changes…",
  title: "Price changes",
  intro: (at: string) =>
    `Recorded App Store price changes of AI subscriptions in every region, measured on local list prices and unaffected by exchange rates. Last collected ${at}.`,
  since: (at: string) => `Recorded since ${at}; no region's price has changed yet.`,
  none: "No prices recorded yet. Once a second collection is in, every price change is listed here.",
  recent: (days: number) => `Changes in the last ${days} days`,
  times: (n: string) => n,
  down: "Cuts",
  up: "Rises",
  direction: "Direction",
  all: "All",
  app: "App",
  allApps: "All apps",
  region: "Region",
  allRegions: "All regions",
  rss: "RSS feed",
  rssFiltered: "RSS feed of the current filter",
  noMatch: "No price change matches.",
  converted: (amount: string) => `about ${amount}`,
  more: (n: number) => `Show more (${n} left)`,
  foot: (source: string, updated: string) =>
    `Each entry is a list price change actually observed by a collection, at its original observation time; the first price collected is only a baseline, not a change. Conversions use current ${source} exchange rates (${updated}), for reference only. `,
  about: "About the data",
};
const TEXT: Dict<typeof zh> = { zh, en };

export function StoreChanges() {
  const t = useText(TEXT);
  const { data, error, retry } = useApi<ChangesResponse>("/api/changes");
  const places = useRegions();
  const [currency, setCurrency] = useCurrency();
  const [direction, setDirection] = useQueryParam<Direction>("dir", "all", ["all", "down", "up"]);
  const [chosen, setApp] = useQueryParam<string>("app", "all");
  const [place, setPlace] = useQueryParam<string>("region", "all");
  const [shown, setShown] = React.useState(PAGE_SIZE);
  // Fixed per visit so counts and the weekly card agree while the page is open.
  const [now] = React.useState(() => Date.now());
  usePageMeta(changesMeta(LANG));
  React.useEffect(() => {
    if (data) markSeen(data.changes, data.since);
  }, [data]);
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );

  const apps = [...new Map(data.changes.map((c) => [c.app.id, c.app])).values()];
  const app = apps.some((a) => a.id === chosen) ? chosen : "all";
  const regions = [...new Map(data.changes.map((c) => [c.code, c.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], LANG));
  // A link from a region without changes keeps its filter, so the page can say there are none.
  const region = /^[a-z]{2}$/.test(place) ? place : "all";
  if (region !== "all" && !regions.some(([code]) => code === region)) regions.push([region, places.data?.regions.find((r) => r.code === region)?.name ?? region.toUpperCase()]);
  const scoped = data.changes.filter((c) => (region === "all" || c.code === region) && (app === "all" || c.app.id === app));
  const list = scoped.filter((c) => direction === "all" || (direction === "down" ? c.pct < 0 : c.pct > 0));
  // The counts follow the chosen app and region; cuts and rises are always both shown.
  const isRecent = (c: FeedChange) => now - Date.parse(c.at) <= RECENT_DAYS * DAY;
  const recent = scoped.filter(isRecent);
  // The feed is capped; when every listed change is recent, the true count may be higher.
  const capped = data.changes.length >= CHANGE_FEED_ITEMS && data.changes.every(isRecent);
  const count = (n: number) => `${n}${capped ? "+" : ""}`;
  const feedParams = new URLSearchParams();
  if (app !== "all") feedParams.set("app", app);
  if (region !== "all") feedParams.set("region", region);
  if (direction !== "all") feedParams.set("dir", direction);
  const feedHref = pageHref("/feed.xml") + (feedParams.size ? `?${feedParams}` : "");
  const feedLabel = feedParams.size ? t.rssFiltered : t.rss;
  const days: { key: string; label: string; items: FeedChange[] }[] = [];
  for (const change of list.slice(0, shown)) {
    const { key, label } = dayLabel(change.at);
    if (days[days.length - 1]?.key !== key) days.push({ key, label, items: [] });
    days[days.length - 1].items.push(change);
  }

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.title}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title}</h1>
        <p>{t.intro(beijingTime(data.collected_at))}</p>
      </div>
      {data.changes.length === 0 ? (
        <section className="store-panel changes-empty">
          <p>
            {data.since
              ? t.since(beijingTime(data.since))
              : t.none}
          </p>
        </section>
      ) : (
        <>
          <div className="changes-summary">
            <div>
              <span>{t.recent(RECENT_DAYS)}</span>
              <strong>{t.times(count(recent.length))}</strong>
            </div>
            <div data-tone="cheaper">
              <span>{t.down}</span>
              <strong>{t.times(count(recent.filter((c) => c.pct < 0).length))}</strong>
            </div>
            <div data-tone="pricier">
              <span>{t.up}</span>
              <strong>{t.times(count(recent.filter((c) => c.pct > 0).length))}</strong>
            </div>
          </div>
          <div className="store-toolbar changes-toolbar">
            <div className="store-filters">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                spacing={0}
                value={direction}
                onValueChange={(next) => next && setDirection(next as Direction)}
                aria-label={t.direction}
              >
                <ToggleGroupItem value="all">{t.all}</ToggleGroupItem>
                <ToggleGroupItem value="down">{t.down}</ToggleGroupItem>
                <ToggleGroupItem value="up">{t.up}</ToggleGroupItem>
              </ToggleGroup>
              {apps.length > 1 && (
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={app}
                  onValueChange={(next) => next && setApp(next)}
                  aria-label={t.app}
                >
                  <ToggleGroupItem value="all">{t.allApps}</ToggleGroupItem>
                  {apps.map((a) => (
                    <ToggleGroupItem key={a.id} value={a.id}>
                      {a.name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              )}
              <Select value={region} onValueChange={setPlace}>
                <SelectTrigger size="sm" aria-label={t.region}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="all">{t.allRegions}</SelectItem>
                  {regions.map(([code, name]) => (
                    <SelectItem key={code} value={code}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="changes-actions">
              <CurrencyToggle value={currency} onChange={setCurrency} />
              <WeeklyCardButton changes={data.changes} now={now} />
              <Button asChild variant="outline">
                <a href={feedHref} target="_blank" rel="noopener" aria-label={feedLabel} title={feedLabel}>
                  <Rss aria-hidden="true" />
                  <span className="changes-rss-label">RSS</span>
                </a>
              </Button>
            </div>
          </div>
          {days.length === 0 ? (
            <section className="store-panel changes-empty">
              <p>{t.noMatch}</p>
            </section>
          ) : (
            days.map((day) => (
              <section className="changes-day" key={day.key}>
                <h2>{day.label}</h2>
                <ol>
                  {day.items.map((c) => {
                    const amount = currency === "USD" ? c.usd : c.cny;
                    return (
                      <li key={`${c.app.id}/${c.plan.id}/${c.code}/${c.at}`}>
                        <BrandIcon category={APP_BRAND[c.app.id]} size={32} />
                        <div>
                          <p className="changes-title">
                            <Link href={`/apps/${c.app.id}/${c.plan.id}`}>{planName(c.plan)}</Link>
                            <span>·</span>
                            <Link href={`/regions/${c.code}`}>{c.name}</Link>
                          </p>
                          <p className="changes-price">
                            <s>{c.from.display_price}</s>
                            <ArrowRight size={12} aria-hidden="true" />
                            <b>{c.to.display_price}</b>
                            {amount !== null && <small>{t.converted(money(amount, currency))}</small>}
                          </p>
                          <time dateTime={c.at}>{beijingTime(c.at)}</time>
                        </div>
                        <span className="changes-pct" data-tone={c.pct < 0 ? "cheaper" : "pricier"}>
                          {c.pct < 0 ? "↓" : "↑"} {signedPercent(c.pct).replace(/^[+-]/, "")}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))
          )}
          {list.length > shown && (
            <div className="changes-more">
              <Button variant="outline" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                {t.more(list.length - shown)}
              </Button>
            </div>
          )}
          <p className="store-caption">
            {t.foot(data.fx.source, data.fx.updated_at)}
            <Link href="/about">{t.about}</Link>
          </p>
        </>
      )}
    </>
  );
}
