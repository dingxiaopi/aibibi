/**
 * Ranking cards for narrow screens: one comparable App Store price per card,
 * with the region and its flag, the local list price (linking to the App Store
 * page it was read from), the converted price, the difference from the US
 * price of the same plan and the original observation time.
 *
 * Every visible word comes from `text`, so another language passes its own
 * strings. Buttons and stars are passed in as slots; this file imports no
 * stylesheet (styles live in pages/app-store.css), which keeps it renderable
 * in tests.
 */
import * as React from "react";
import type { RankedPrice } from "../../shared/app-prices";
import { beijingTime, money, signedPercent } from "../../shared/app-store-meta";
import { regionFlag } from "../../shared/region-flag";
import { Link } from "./link";
import { formatTime, type Dict } from "../../shared/i18n";
import { LANG } from "../lib/i18n";

export type PriceCardText = {
  /** Difference from the US price of the same plan, e.g. "比美区 -12%". */
  vsUs: (percent: string) => string;
  /** Shown on the US card itself. */
  usBase: string;
  /** The plan has no comparable US price. */
  noUs: string;
  /** Position among every comparable region, e.g. "第 3 / 40". */
  rank: (rank: number, total: number) => string;
  /** Before the observation time. */
  observed: string;
  lowest: string;
  highest: string;
  /** After a list price that excludes tax (US, Canada). */
  excludesTax: string;
  /** Tooltip of the local price link. */
  openStore: string;
  /** Screen-reader note for a saved region. */
  mine: string;
  /** Formats the original observation time. */
  time: (iso: string) => string;
};

export const PRICE_CARD_TEXT: PriceCardText = {
  vsUs: (percent) => `比美区 ${percent}`,
  usBase: "美区基准",
  noUs: "美区无可比价格",
  rank: (rank, total) => `第 ${rank} / ${total}`,
  observed: "采集于",
  lowest: "最低",
  highest: "最高",
  excludesTax: "不含税",
  openStore: "打开该地区 App Store 页面",
  mine: "（我的地区）",
  time: beijingTime,
};

export const PRICE_CARD_TEXTS: Dict<PriceCardText> = {
  zh: PRICE_CARD_TEXT,
  en: {
    vsUs: (percent) => `${percent} vs US`,
    usBase: "US baseline",
    noUs: "No comparable US price",
    rank: (rank, total) => `${rank} of ${total}`,
    observed: "Collected",
    lowest: "Lowest",
    highest: "Highest",
    excludesTax: "excl. tax",
    openStore: "Open this region's App Store page",
    mine: " (my region)",
    time: (iso) => formatTime(iso, "en"),
  },
};
/** Card text in the page's language. */
const TEXT = PRICE_CARD_TEXTS[LANG];

export type CardCurrency = "CNY" | "USD";

export const cardAmount = (price: RankedPrice, currency: CardCurrency) =>
  money(currency === "USD" ? price.usd : price.cny, currency);

/** Tone and words for the difference from the US. */
export function vsUsLabel(price: Pick<RankedPrice, "code" | "vs_us">, text: PriceCardText = TEXT) {
  if (price.code === "us") return { label: text.usBase, tone: undefined };
  if (price.vs_us === null) return { label: text.noUs, tone: undefined };
  return {
    label: text.vsUs(signedPercent(price.vs_us)),
    tone: price.vs_us < 0 ? ("cheaper" as const) : price.vs_us > 0 ? ("pricier" as const) : undefined,
  };
}

/** Flag, linked region name and currency. */
export function RegionLabel({ price, mine, text = TEXT }: {
  price: Pick<RankedPrice, "code" | "name" | "currency">;
  mine?: boolean;
  text?: PriceCardText;
}) {
  const flag = regionFlag(price.code);
  return (
    <span className="price-card-region">
      {flag && (
        <span className="price-card-flag" aria-hidden="true">
          {flag}
        </span>
      )}
      <Link href={`/regions/${price.code}`}>{price.name}</Link>
      {mine && <span className="sr-only">{text.mine}</span>}
      <small>{price.currency}</small>
    </span>
  );
}

export function PriceCard({
  price,
  currency,
  heading,
  showRegion = !heading,
  total,
  aside,
  amount,
  notes,
  meta,
  mine,
  base,
  showMark = true,
  text = TEXT,
}: {
  price: RankedPrice;
  currency: CardCurrency;
  /** Card title; defaults to the region. Pass a plan link where the region is already known. */
  heading?: React.ReactNode;
  /** Show the region line (flag, name, currency); on by default when there is no other heading. */
  showRegion?: boolean;
  /** Number of comparable regions; shows the rank when given. */
  total?: number;
  /** Top-right slot, e.g. the my-regions star. */
  aside?: React.ReactNode;
  /** Replaces the converted price, e.g. with a button that opens details. */
  amount?: React.ReactNode;
  /** Extra lines under the prices: tax estimate, yearly saving, recent change. */
  notes?: React.ReactNode;
  /** Extra items in the meta line, e.g. the difference from the chosen region. */
  meta?: React.ReactNode;
  mine?: boolean;
  /** The comparison region of the page. */
  base?: boolean;
  /** Label the globally lowest and highest regions; off where every card is a lowest price. */
  showMark?: boolean;
  text?: PriceCardText;
}) {
  const vs = vsUsLabel(price, text);
  // Region rankings lead with the position; cards titled by a plan spell it out with the total.
  const leadRank = total !== undefined && !heading;
  const mark = !showMark ? null : price.mark === "lowest" ? text.lowest : price.mark === "highest" ? text.highest : null;
  return (
    <article
      className="price-card"
      data-mark={price.mark ?? undefined}
      data-mine={mine || undefined}
      data-base={base || undefined}
    >
      <header>
        {leadRank && (
          <span className="price-card-rank" title={text.rank(price.rank, total)}>
            {price.rank}
          </span>
        )}
        <div className="price-card-title">
          {heading}
          {showRegion && <RegionLabel price={price} mine={mine} text={text} />}
        </div>
        {mark && <span className="price-card-mark">{mark}</span>}
        {aside}
      </header>
      <div className="price-card-prices">
        <strong className="price-card-converted">{amount ?? cardAmount(price, currency)}</strong>
        <a className="price-card-local" href={price.source_url} target="_blank" rel="noreferrer" title={text.openStore}>
          {price.display_price}
          {price.tax && <small> · {text.excludesTax}</small>}
        </a>
      </div>
      {notes && <div className="price-card-notes">{notes}</div>}
      <footer className="price-card-meta">
        <span className="price-card-vs" data-tone={vs.tone}>
          {vs.label}
        </span>
        {total !== undefined && !leadRank && <span>{text.rank(price.rank, total)}</span>}
        {meta}
        <time dateTime={price.observed_at}>
          {text.observed} {text.time(price.observed_at)}
        </time>
      </footer>
    </article>
  );
}
