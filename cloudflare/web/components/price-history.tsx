import * as React from "react";
import { money, signedPercent } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, showTime as beijingTime } from "../lib/i18n";
import {
  TREND_DAYS,
  lastChanges,
  trendSeries,
  type PriceHistoryResponse,
  type TrendPoint,
} from "../../shared/price-history";
import { Link } from "@/components/link";
import { Button } from "@/components/ui/button";
import type { Currency } from "../lib/app-store";

const zh = {
  series: { lowest: "全球最低", median: "中位数", us: "美区" },
  caption: (days: number) => `近 ${days} 天 · 按当前汇率折算，只反映 App Store 调价`,
  chart: (days: number) => `近 ${days} 天全球最低价、中位数和美区价格走势，调价明细见下表`,
  title: "价格走势与调价记录",
  head: ["时间", "地区", "原价", "新价", "变化"],
  since: (at: string) => `自 ${at} 开始记录，各地区价格还没有变化。有调价时会在这里显示走势和明细。`,
  none: "还没有价格记录。",
  more: (n: number) => `显示全部（还有 ${n} 条）`,
  last: (at: string) => `最近一次调价：${at} 采集到`,
  regions: (n: number) => `${n} 个地区`,
  details: "查看调价记录",
  unchanged: (at: string) => `自 ${at} 开始记录以来没有调价`,
};
const en: typeof zh = {
  series: { lowest: "Lowest worldwide", median: "Median", us: "US" },
  caption: (days: number) => `Last ${days} days · converted at today's rates, so only App Store price changes show`,
  chart: (days: number) => `Lowest, median and US price over the last ${days} days; the changes are listed in the table below`,
  title: "Price trend and changes",
  head: ["Date", "Region", "Old price", "New price", "Change"],
  since: (at: string) => `Recorded since ${at}; no region's price has changed yet. Changes will appear here with a trend.`,
  none: "No prices recorded yet.",
  more: (n: number) => `Show all (${n} more)`,
  last: (at: string) => `Last price change: observed ${at},`,
  regions: (n: number) => `${n} regions`,
  details: "See the changes",
  unchanged: (at: string) => `No price change since records began on ${at}`,
};
const T = ({ zh, en } as Dict<typeof zh>)[LANG];
const SERIES = (["lowest", "median", "us"] as const).map((key) => ({ key, name: T.series[key] }));
type SeriesKey = (typeof SERIES)[number]["key"];

/** Changes listed before "show all". */
const LOG_ROWS = 30;
const HEIGHT = 220;
const PAD = { top: 12, right: 12, bottom: 26, left: 56 };

function niceTicks(min: number, max: number, count = 4) {
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.1, 1);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * magnitude)
    .find((s) => s >= raw)!;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step)
    ticks.push(Math.round(v * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Step path: a price holds until the day it changes. */
function stepPath(
  points: TrendPoint[],
  key: SeriesKey,
  x: (i: number) => number,
  y: (v: number) => number,
) {
  let d = "";
  let last: number | null = null;
  points.forEach((p, i) => {
    const v = p[key];
    if (v === null) {
      last = null;
      return;
    }
    if (last === null) d += `M${x(i)},${y(v)}`;
    else if (v !== last) d += `H${x(i)}V${y(v)}`;
    last = v;
  });
  if (last !== null) d += `H${x(points.length - 1)}`;
  return d;
}

/** Daily lowest, median and US price at today's exchange rate; hover for the values of a day. */
export function PriceTrend({
  history,
  currency,
}: {
  history: PriceHistoryResponse;
  currency: Currency;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(640);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, Math.round(entry.contentRect.width))),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const points = React.useMemo(
    () => trendSeries(history, currency, Date.now()),
    [history, currency],
  );
  const first = points.findIndex((p) => p.lowest !== null);
  const shown = first < 0 ? [] : points.slice(Math.max(0, first - 1));
  const values = shown.flatMap((p) =>
    SERIES.map((s) => p[s.key]).filter((v): v is number => v !== null),
  );
  if (!values.length) return null;
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left +
    (shown.length > 1 ? (i / (shown.length - 1)) * plotW : plotW / 2);
  const y = (v: number) =>
    PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const labelEvery = Math.max(
    1,
    Math.ceil(shown.length / Math.max(2, Math.floor(plotW / 72))),
  );
  const active = hover === null ? null : shown[hover];
  const pick = (clientX: number) => {
    const box = ref.current!.getBoundingClientRect();
    const i = Math.round(
      ((clientX - box.left - PAD.left) / plotW) * (shown.length - 1),
    );
    setHover(Math.min(shown.length - 1, Math.max(0, i)));
  };
  return (
    <figure className="store-trend">
      <figcaption>
        <ul className="store-trend-legend">
          {SERIES.map((s, i) => (
            <li key={s.key}>
              <i data-series={i + 1} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
        <span>{T.caption(TREND_DAYS)}</span>
      </figcaption>
      <div
        ref={ref}
        className="store-trend-plot"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        tabIndex={0}
        role="img"
        aria-label={T.chart(TREND_DAYS)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft")
            setHover((h) => Math.max(0, (h ?? shown.length) - 1));
          if (e.key === "ArrowRight")
            setHover((h) => Math.min(shown.length - 1, (h ?? -1) + 1));
        }}
        onBlur={() => setHover(null)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line
                className="store-trend-grid"
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(t)}
                y2={y(t)}
              />
              <text
                className="store-trend-axis"
                x={PAD.left - 8}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {money(t, currency)}
              </text>
            </g>
          ))}
          {shown.map((p, i) =>
            i % labelEvery === 0 ? (
              <text
                key={p.day}
                className="store-trend-axis"
                x={x(i)}
                y={HEIGHT - 6}
                textAnchor="middle"
              >
                {p.day.slice(5)}
              </text>
            ) : null,
          )}
          {hover !== null && (
            <line
              className="store-trend-cursor"
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={PAD.top + plotH}
            />
          )}
          {SERIES.map((s, i) => (
            <path
              key={s.key}
              className="store-trend-line"
              data-series={i + 1}
              d={stepPath(shown, s.key, x, y)}
            />
          ))}
          {active &&
            SERIES.map((s, i) =>
              active[s.key] === null ? null : (
                <circle
                  key={s.key}
                  className="store-trend-dot"
                  data-series={i + 1}
                  cx={x(hover!)}
                  cy={y(active[s.key]!)}
                  r={4}
                />
              ),
            )}
        </svg>
        {active && (
          <div
            className="store-trend-tip"
            style={{ left: Math.min(Math.max(x(hover!), 90), width - 90) }}
            role="status"
          >
            <b>{active.day}</b>
            {SERIES.map((s, i) => (
              <span key={s.key}>
                <i data-series={i + 1} aria-hidden="true" />
                <strong>
                  {active[s.key] === null
                    ? "—"
                    : money(active[s.key]!, currency)}
                </strong>
                {s.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}

/** One line above the ranking: when this plan's price last changed, where and by how much. */
export function LastChange({ history, onShow }: { history: PriceHistoryResponse; onShow: () => void }) {
  const changes = lastChanges(history);
  if (!changes.length)
    return history.since ? (
      <p className="store-last-change">{T.unchanged(beijingTime(history.since).slice(0, 10))}</p>
    ) : null;
  const pcts = changes.map((c) => c.pct);
  const low = Math.min(...pcts);
  const high = Math.max(...pcts);
  return (
    <p className="store-last-change">
      {T.last(beijingTime(changes[0].at).slice(0, 10))}{" "}
      {changes.length === 1 ? changes[0].name : T.regions(changes.length)}{" "}
      <span className="store-delta" data-tone={high < 0 ? "cheaper" : low > 0 ? "pricier" : undefined}>
        {low === high ? signedPercent(low) : `${signedPercent(low)} ~ ${signedPercent(high)}`}
      </span>
      <Button type="button" variant="link" size="sm" onClick={onShow}>
        {T.details}
      </Button>
    </p>
  );
}

/** Trend (once any price has changed) and the change log of one plan. */
export function PriceHistory({
  history,
  currency,
}: {
  history: PriceHistoryResponse | null;
  currency: Currency;
}) {
  const [all, setAll] = React.useState(false);
  if (!history) return null;
  const listed = all ? history.changes : history.changes.slice(0, LOG_ROWS);
  return (
    <section className="store-panel" aria-labelledby="price-history-title">
      <div className="store-panel-head">
        <h2 id="price-history-title">{T.title}</h2>
      </div>
      {history.changes.length ? (
        <>
          <PriceTrend history={history} currency={currency} />
          <div className="store-changes-scroll">
            <table className="store-changes">
              <thead>
                <tr>
                  {T.head.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {listed.map((c) => (
                  <tr key={`${c.code}-${c.at}`}>
                    <td title={beijingTime(c.at)}>{beijingTime(c.at).slice(0, 10)}</td>
                    <th scope="row">
                      <Link href={`/regions/${c.code}`}>{c.name}</Link>
                    </th>
                    <td>{c.from.display_price}</td>
                    <td>{c.to.display_price}</td>
                    <td>
                      <span
                        className="store-delta"
                        data-tone={
                          c.pct < 0
                            ? "cheaper"
                            : c.pct > 0
                              ? "pricier"
                              : undefined
                        }
                      >
                        {signedPercent(c.pct)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {history.changes.length > listed.length && (
            <div className="changes-more">
              <Button variant="outline" onClick={() => setAll(true)}>
                {T.more(history.changes.length - listed.length)}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="store-empty">
          {history.since
            ? T.since(beijingTime(history.since))
            : T.none}
        </p>
      )}
    </section>
  );
}
