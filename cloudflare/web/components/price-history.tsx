import * as React from "react";
import { beijingTime, money, signedPercent } from "../../shared/app-store-meta";
import {
  TREND_DAYS,
  trendSeries,
  type PriceHistoryResponse,
  type TrendPoint,
} from "../../shared/price-history";
import { Link } from "@/components/link";
import type { Currency } from "../lib/app-store";

const SERIES = [
  { key: "lowest", name: "全球最低" },
  { key: "median", name: "中位数" },
  { key: "us", name: "美区" },
] as const;
type SeriesKey = (typeof SERIES)[number]["key"];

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
        <span>近 {TREND_DAYS} 天 · 按当前汇率折算，只反映 App Store 调价</span>
      </figcaption>
      <div
        ref={ref}
        className="store-trend-plot"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        tabIndex={0}
        role="img"
        aria-label={`近 ${TREND_DAYS} 天全球最低价、中位数和美区价格走势，调价明细见下表`}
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

/** Trend (once any price has changed) and the change log of one plan. */
export function PriceHistory({
  history,
  currency,
}: {
  history: PriceHistoryResponse | null;
  currency: Currency;
}) {
  if (!history) return null;
  return (
    <section className="store-panel" aria-labelledby="price-history-title">
      <div className="store-panel-head">
        <h2 id="price-history-title">价格走势与调价记录</h2>
      </div>
      {history.changes.length ? (
        <>
          <PriceTrend history={history} currency={currency} />
          <div className="store-changes-scroll">
            <table className="store-changes">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>地区</th>
                  <th>原价</th>
                  <th>新价</th>
                  <th>变化</th>
                </tr>
              </thead>
              <tbody>
                {history.changes.slice(0, 30).map((c) => (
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
        </>
      ) : (
        <p className="store-empty">
          {history.since
            ? `自 ${beijingTime(history.since)} 开始记录，各地区价格还没有变化。有调价时会在这里显示走势和明细。`
            : "还没有价格记录。"}
        </p>
      )}
    </section>
  );
}
