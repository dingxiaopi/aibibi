import * as React from "react";
import { ArrowRight, Rss } from "lucide-react";
import { beijingTime, changesMeta, money, planName, signedPercent } from "../../shared/app-store-meta";
import { CHANGE_FEED_ITEMS, type ChangesResponse, type FeedChange } from "../../shared/price-history";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle } from "@/components/app-prices";
import { WeeklyCardButton } from "@/components/share-card";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { APP_BRAND, useCurrency, usePageMeta } from "../lib/app-store";
import { useApi } from "../lib/use-api";
import "./app-store.css";

type Direction = "all" | "down" | "up";
const DAY = 86_400_000;
const RECENT_DAYS = 30;
const PAGE_SIZE = 50;
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/** Calendar day in UTC+8, the site's audience. */
function dayLabel(iso: string) {
  const d = new Date(Date.parse(iso) + 8 * 3_600_000);
  return {
    key: d.toISOString().slice(0, 10),
    label: `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日 · 周${WEEKDAYS[d.getUTCDay()]}`,
  };
}

export function StoreChanges() {
  const { data, error, retry } = useApi<ChangesResponse>("/api/changes");
  const [currency, setCurrency] = useCurrency();
  const [direction, setDirection] = React.useState<Direction>("all");
  const [app, setApp] = React.useState("all");
  const [shown, setShown] = React.useState(PAGE_SIZE);
  // Fixed per visit so counts and the weekly card agree while the page is open.
  const [now] = React.useState(() => Date.now());
  usePageMeta(changesMeta());
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取价格动态…" />
    );

  const recent = data.changes.filter((c) => now - Date.parse(c.at) <= RECENT_DAYS * DAY);
  // The feed is capped; when every listed change is recent, the true count may be higher.
  const capped = data.changes.length >= CHANGE_FEED_ITEMS && recent.length === data.changes.length;
  const count = (n: number) => `${n}${capped ? "+" : ""}`;
  const apps = [...new Map(data.changes.map((c) => [c.app.id, c.app])).values()];
  const list = data.changes.filter(
    (c) =>
      (direction === "all" || (direction === "down" ? c.pct < 0 : c.pct > 0)) && (app === "all" || c.app.id === app),
  );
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
        <span>/</span>价格动态
      </div>
      <div className="catalog-page-title">
        <h1>价格动态</h1>
        <p>
          各地区 App Store 的 AI 订阅调价记录，涨跌按本币标价计算，不受汇率影响。最近采集于{" "}
          {beijingTime(data.collected_at)}。
        </p>
      </div>
      {data.changes.length === 0 ? (
        <section className="store-panel changes-empty">
          <p>
            {data.since
              ? `自 ${beijingTime(data.since)} 开始记录，各地区价格还没有变化。`
              : "还没有价格记录。采集到第二次价格后，这里会列出每一次调价。"}
          </p>
        </section>
      ) : (
        <>
          <div className="changes-summary">
            <div>
              <span>近 {RECENT_DAYS} 天变动</span>
              <strong>{count(recent.length)} 次</strong>
            </div>
            <div data-tone="cheaper">
              <span>降价</span>
              <strong>{count(recent.filter((c) => c.pct < 0).length)} 次</strong>
            </div>
            <div data-tone="pricier">
              <span>涨价</span>
              <strong>{count(recent.filter((c) => c.pct > 0).length)} 次</strong>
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
                aria-label="涨跌"
              >
                <ToggleGroupItem value="all">全部</ToggleGroupItem>
                <ToggleGroupItem value="down">降价</ToggleGroupItem>
                <ToggleGroupItem value="up">涨价</ToggleGroupItem>
              </ToggleGroup>
              {apps.length > 1 && (
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={app}
                  onValueChange={(next) => next && setApp(next)}
                  aria-label="应用"
                >
                  <ToggleGroupItem value="all">全部应用</ToggleGroupItem>
                  {apps.map((a) => (
                    <ToggleGroupItem key={a.id} value={a.id}>
                      {a.name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              )}
            </div>
            <div className="changes-actions">
              <CurrencyToggle value={currency} onChange={setCurrency} />
              <WeeklyCardButton changes={data.changes} now={now} />
              <Button asChild variant="outline">
                <a href="/feed.xml" target="_blank" rel="noopener" aria-label="RSS 订阅" title="RSS 订阅">
                  <Rss aria-hidden="true" />
                  <span className="changes-rss-label">RSS</span>
                </a>
              </Button>
            </div>
          </div>
          {days.length === 0 ? (
            <section className="store-panel changes-empty">
              <p>没有符合条件的调价记录。</p>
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
                            {amount !== null && <small>折合 {money(amount, currency)}</small>}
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
                显示更多（还有 {list.length - shown} 条）
              </Button>
            </div>
          )}
          <p className="store-caption">
            每条记录对应一次实际采集到的标价变化，时间为原始观察时间；首次采集到的价格只作为基准，不算调价。折算使用{" "}
            {data.fx.source} 当前汇率（{data.fx.updated_at}），仅作参考。<Link href="/about">数据说明</Link>
          </p>
        </>
      )}
    </>
  );
}
