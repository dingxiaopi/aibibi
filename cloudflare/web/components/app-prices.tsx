import * as React from "react";
import { Button } from "./ui/button";
import { ChevronDown, ExternalLink, X, ChevronRight } from "lucide-react";
import type { Excluded, PlanBoard, RankedPrice, RegionRef } from "../../shared/app-prices";
import type { PriceChange } from "../../shared/price-history";
import { money, signedPercent, taxLine, yearlySaving } from "../../shared/app-store-meta";
import { LANG, LIST_SEP, showTime as beijingTime, useText } from "../lib/i18n";
import type { Dict } from "../../shared/i18n";
import { Link } from "@/components/link";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { REASON_NAMES, type Currency } from "../lib/app-store";
import { paymentMethods, paymentText } from "../../shared/payment-methods";
import { withTax } from "../../shared/region-tax";
import { PriceCard } from "@/components/price-card";
import { useNarrow } from "../lib/use-media";

const zh = {
  currency: "折算币种",
  cny: "折合人民币",
  usd: "折合美元",
  withTax: (from: string, to: string) => `含税约 ${from}–${to}`,
  yearlyTitle: "同一地区本币标价：年付 ÷（月付 × 12）",
  usBase: "美区基准",
  vsUsTitle: "相对美区同一套餐",
  lowestPrice: "最低价格",
  exclTax: " · 不含税",
  listPrice: (region: string) => `${region}标价`,
  noPrice: "暂无可比价格",
  highestPrice: "最高价格",
  onlyOne: "只有一个地区有价格",
  against: (region: string) => `相对${region}标价`,
  base: "基准",
  noRegions: "没有符合条件的地区。",
  showAll: (n: number) => `显示全部 ${n} 个地区`,
  shown: (total: number, shown: number) => `共 ${total} 个地区，显示 ${shown} 个`,
  details: (region: string, price: string) => `${region} ${price} 价格详情`,
  changeTitle: (at: string, from: string, to: string) => `${at} 调价：${from} → ${to}`,
  cut: "降价",
  rise: "涨价",
  vsRegion: (region: string) => `相对${region}`,
  openStore: "打开该地区 App Store 页面",
  lowest: "最低",
  highest: "最高",
  close: "关闭详情",
  local: "本币标价",
  recent: "近期调价",
  observed: "采集于",
  guide: "购买教程",
  current: "当前对比地区",
  setBase: "设为对比地区",
  viewStore: "查看 App Store",
  closeOnly: "关闭",
  excluded: (n: number) => `${n} 个地区未参与排行`,
  lastSeen: (at: string) => `最后看到 ${at}`,
};
const en: typeof zh = {
  currency: "Converted currency",
  cny: "In CNY",
  usd: "In USD",
  withTax: (from: string, to: string) => `about ${from}–${to} with tax`,
  yearlyTitle: "Local list prices in the same region: yearly ÷ (monthly × 12)",
  usBase: "US baseline",
  vsUsTitle: "Against the same plan in the US",
  lowestPrice: "Lowest price",
  exclTax: " · excl. tax",
  listPrice: (region: string) => `${region} list price`,
  noPrice: "No comparable price",
  highestPrice: "Highest price",
  onlyOne: "Only one region has a price",
  against: (region: string) => `against the ${region} list price`,
  base: "baseline",
  noRegions: "No region matches.",
  showAll: (n: number) => `Show all ${n} regions`,
  shown: (total: number, shown: number) => `${shown} of ${total} regions`,
  details: (region: string, price: string) => `${region} ${price} price details`,
  changeTitle: (at: string, from: string, to: string) => `Price changed ${at}: ${from} → ${to}`,
  cut: "Cut",
  rise: "Rise",
  vsRegion: (region: string) => `vs ${region}`,
  openStore: "Open this region's App Store page",
  lowest: "Lowest",
  highest: "Highest",
  close: "Close details",
  local: "Local list price",
  recent: "Recent change",
  observed: "Collected",
  guide: "How to buy",
  current: "Current comparison region",
  setBase: "Compare against this region",
  viewStore: "View in App Store",
  closeOnly: "Close",
  excluded: (n: number) => `${n} ${n === 1 ? "region is" : "regions are"} not ranked`,
  lastSeen: (at: string) => `Last observed ${at}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

export const converted = (price: RankedPrice, currency: Currency) =>
  money(currency === "USD" ? price.usd : price.cny, currency);

export function CurrencyToggle({ value, onChange }: { value: Currency; onChange: (value: Currency) => void }) {
  const t = useText(TEXT);
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={value}
      onValueChange={(next) => next && onChange(next as Currency)}
      aria-label={t.currency}
    >
      {/* English readers see dollars first. */}
      {LANG === "en" ? (
        <>
          <ToggleGroupItem value="USD">{t.usd}</ToggleGroupItem>
          <ToggleGroupItem value="CNY">{t.cny}</ToggleGroupItem>
        </>
      ) : (
        <>
          <ToggleGroupItem value="CNY">{t.cny}</ToggleGroupItem>
          <ToggleGroupItem value="USD">{t.usd}</ToggleGroupItem>
        </>
      )}
    </ToggleGroup>
  );
}

/** Tax-exclusive regions (US, Canada): the estimated checkout range where a rate range is published. */
export function TaxNote({
  price,
  currency,
  compact = false,
}: {
  price: RankedPrice;
  currency: Currency;
  /** Only the estimated range, for pages that already say the region excludes tax. */
  compact?: boolean;
}) {
  const t = useText(TEXT);
  if (!price.tax) return null;
  const amount = currency === "USD" ? price.usd : price.cny;
  const range = withTax(amount, price.tax);
  if (compact && !range) return null;
  return (
    <small className="store-tax" data-compact={compact || undefined} title={price.tax.note}>
      {compact && range
        ? t.withTax(money(range[0], currency), money(range[1], currency))
        : taxLine(amount, price.tax, currency, LANG)}
    </small>
  );
}

/** Yearly plans: saving against twelve months of the monthly plan in the same region. */
export function YearlySaving({ price }: { price: RankedPrice }) {
  const t = useText(TEXT);
  if (price.vs_monthly === null || price.vs_monthly === undefined) return null;
  return (
    <small
      className="store-yearly"
      data-tone={price.vs_monthly > 0 ? "cheaper" : price.vs_monthly < 0 ? "pricier" : undefined}
      title={t.yearlyTitle}
    >
      {yearlySaving(price.vs_monthly, LANG)}
    </small>
  );
}

/** Percent against the US price of the same plan; the US row is the reference. */
export function VsUs({ price }: { price: RankedPrice }) {
  const t = useText(TEXT);
  if (price.code === "us") return <span className="store-delta">{t.usBase}</span>;
  if (price.vs_us === null) return <span className="store-delta">—</span>;
  return (
    <span
      className="store-delta"
      data-tone={price.vs_us < 0 ? "cheaper" : price.vs_us > 0 ? "pricier" : undefined}
      title={t.vsUsTitle}
    >
      {signedPercent(price.vs_us)}
    </span>
  );
}

export function SummaryCards({
  board,
  currency,
  base,
  region,
}: {
  board: PlanBoard;
  currency: Currency;
  base?: RankedPrice;
  region?: RegionRef;
}) {
  const t = useText(TEXT);
  const { lowest, highest } = board;
  const missing = board.excluded.find((r) => r.code === region?.code);
  if (!lowest) return null;
  return (
    <div className="store-summary">
      <div data-tone="cheaper">
        <span>{t.lowestPrice}</span>
        <strong>{converted(lowest, currency)}</strong>
        <small>
          <Link href={`/regions/${lowest.code}`}>{lowest.name}</Link> · {lowest.display_price}
          {lowest.tax && t.exclTax}
        </small>
      </div>
      <div>
        <span>{t.listPrice(region?.name ?? "")}</span>
        <strong>{base ? converted(base, currency) : "—"}</strong>
        <small>
          {base
            ? `${base.display_price}${base.tax ? t.exclTax : ""}`
            : missing
              ? REASON_NAMES[missing.reason]
              : t.noPrice}
        </small>
      </div>
      <div>
        <span>{t.highestPrice}</span>
        <strong>{highest ? converted(highest, currency) : "—"}</strong>
        <small>
          {highest ? (
            <>
              <Link href={`/regions/${highest.code}`}>{highest.name}</Link> · {highest.display_price}
            </>
          ) : (
            t.onlyOne
          )}
        </small>
      </div>
    </div>
  );
}

/** Percent against the chosen comparison region. */
export function Difference({ price, base }: { price: RankedPrice; base?: RankedPrice }) {
  const t = useText(TEXT);
  if (!base?.cny) return <span className="store-delta">—</span>;
  if (price.code === base.code) return <span className="store-delta">{t.base}</span>;
  const pct = Math.round((price.cny / base.cny - 1) * 100);
  return (
    <span
      className="store-delta"
      title={t.against(base.name)}
      data-tone={pct < 0 ? "cheaper" : pct > 0 ? "pricier" : undefined}
    >
      {signedPercent(pct)}
    </span>
  );
}

/** Cards shown on a phone before "show all". */
const CARDS = 10;

/** Cheapest first. Bars are relative to the most expensive region; colour marks the lowest and highest tier. */
export function PriceRanking({
  prices,
  currency,
  total,
  changes,
  base,
  onSelect,
  plan,
}: {
  base?: RankedPrice;
  onSelect: (code: string) => void;
  plan: string;
  prices: RankedPrice[];
  currency: Currency;
  total: number;
  /** Recent local-price changes by region code. */
  changes?: Map<string, PriceChange>;
}) {
  const t = useText(TEXT);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = React.useState<string>();
  const detail = prices.find((p) => p.code === selected);
  const changeDetail = selected ? changes?.get(selected) : undefined;
  const narrow = useNarrow();
  const max = Math.max(...prices.map((p) => (currency === "USD" ? p.usd : p.cny)), 1);
  const [all, setAll] = React.useState(false);
  if (!prices.length) return <p className="store-empty">{t.noRegions}</p>;
  // Dozens of cards bury the rest of the page on a phone; the comparison region always stays in view.
  const folded = narrow && !all && prices.length > CARDS + 3;
  const cards = folded ? prices.filter((p, i) => i < CARDS || p.code === base?.code) : prices;
  const open = (code: string) => {
    setSelected(code);
    dialog.current?.showModal();
  };
  return (
    <>
      {narrow ? (
        <>
        <ol className="price-cards" aria-label={t.shown(total, cards.length)}>
          {cards.map((price) => {
            const change = changes?.get(price.code);
            return (
              <li key={price.code}>
                <PriceCard
                  price={price}
                  currency={currency}
                  total={total}
                  base={price.code === base?.code}
                  amount={
                    <Button
                      variant="ghost"
                      className="price-card-details"
                      aria-label={t.details(price.name, converted(price, currency))}
                      onClick={() => open(price.code)}
                    >
                      {converted(price, currency)}
                      <ChevronRight />
                    </Button>
                  }
                  notes={
                    (change || price.tax || price.vs_monthly != null) && (
                      <>
                        {change && (
                          <small
                            className="store-change"
                            data-tone={change.pct < 0 ? "cheaper" : "pricier"}
                            title={t.changeTitle(beijingTime(change.at), change.from.display_price, change.to.display_price)}
                          >
                            {change.pct < 0 ? t.cut : t.rise} {signedPercent(change.pct)}
                          </small>
                        )}
                        <YearlySaving price={price} />
                        <TaxNote price={price} currency={currency} compact />
                      </>
                    )
                  }
                  meta={
                    base && base.code !== "us" && base.code !== price.code ? (
                      <span>
                        {t.vsRegion(base.name)} <Difference price={price} base={base} />
                      </span>
                    ) : undefined
                  }
                />
              </li>
            );
          })}
        </ol>
        {folded && (
          <Button variant="outline" className="price-cards-more" onClick={() => setAll(true)}>
            {t.showAll(prices.length)}
          </Button>
        )}
        </>
      ) : (
      <ol className="store-ranking" aria-label={t.shown(total, prices.length)}>
        {prices.map((price) => {
          const value = currency === "USD" ? price.usd : price.cny;
          const change = changes?.get(price.code);
          return (
            <li
              key={price.code}
              data-base={price.code === base?.code || undefined}
              data-mark={price.mark ?? undefined}
            >
              <span className="store-rank">{price.rank}</span>
              <span className="store-region">
                <Link href={`/regions/${price.code}`}>{price.name}</Link>
                <small>{price.currency}</small>
                {change && (
                  <small
                    className="store-change"
                    data-tone={change.pct < 0 ? "cheaper" : "pricier"}
                    title={t.changeTitle(beijingTime(change.at), change.from.display_price, change.to.display_price)}
                  >
                    {change.pct < 0 ? t.cut : t.rise} {signedPercent(change.pct)}
                  </small>
                )}
                <YearlySaving price={price} />
                <TaxNote price={price} currency={currency} />
              </span>
              <a
                className="store-local"
                href={price.source_url}
                target="_blank"
                rel="noreferrer"
                title={t.openStore}
              >
                {price.display_price}
              </a>
              <span className="store-bar" aria-hidden="true">
                <i style={{ width: `${(value / max) * 100}%` }} />
              </span>
              <Button
                variant="ghost"
                className="store-converted"
                aria-label={t.details(price.name, converted(price, currency))}
                onClick={() => open(price.code)}
              >
                {converted(price, currency)}
                <ChevronRight />
              </Button>
              <Difference price={price} base={base} />
              <span className="store-mark">
                {price.mark === "lowest" ? t.lowest : price.mark === "highest" ? t.highest : ""}
              </span>
            </li>
          );
        })}
      </ol>
      )}
      <dialog
        className="price-sheet"
        aria-labelledby="detail-title"
        ref={dialog}
        onClose={() => setSelected(undefined)}
      >
        {detail ? (
          <>
            <header>
              <h2 id="detail-title">
                {detail.name} · {plan}
              </h2>
              <Button variant="ghost" size="icon" aria-label={t.close} onClick={() => dialog.current?.close()}>
                <X />
              </Button>
            </header>
            <strong>{converted(detail, currency)}</strong>
            <p>
              {t.local} {detail.display_price} <TaxNote price={detail} currency={currency} />
            </p>
            {base && (
              <p>
                {t.against(base.name)} <Difference price={detail} base={base} />
              </p>
            )}
            {changeDetail && (
              <p>
                {t.recent} {changeDetail.from.display_price} → {changeDetail.to.display_price}
              </p>
            )}
            <p>
              {t.observed} {beijingTime(detail.observed_at)}
            </p>
            {paymentMethods(detail.code) && (
              <p>
                {paymentText(detail.code, detail.name, LANG)} <Link href="/guide">{t.guide}</Link>
              </p>
            )}
            <footer>
              <Button
                variant="outline"
                disabled={base?.code === detail.code}
                onClick={() => {
                  onSelect(detail.code);
                  dialog.current?.close();
                }}
              >
                {base?.code === detail.code ? t.current : t.setBase}
              </Button>
              <StoreLink href={detail.source_url}>{t.viewStore}</StoreLink>
            </footer>
          </>
        ) : (
          <Button onClick={() => dialog.current?.close()}>{t.closeOnly}</Button>
        )}
      </dialog>
    </>
  );
}

const RegionNames = ({ items }: { items: Excluded[] }) =>
  items.map((item, index) => (
    <React.Fragment key={item.code}>
      {index > 0 && LIST_SEP}
      <Link href={`/regions/${item.code}`}>{item.name}</Link>
    </React.Fragment>
  ));

/** Prices too old to compare, in region order; a read time shared by all is said once. */
function LastPrices({ items }: { items: Excluded[] }) {
  const t = useText(TEXT);
  const times = new Set(items.map((item) => item.observed_at));
  const shared = times.size === 1 ? items[0].observed_at : null;
  return (
    <>
      {shared && <small>{t.lastSeen(beijingTime(shared))}</small>}
      <ul className="store-last-prices">
        {items.map((item) => (
          <li key={item.code}>
            <Link href={`/regions/${item.code}`}>{item.name}</Link>
            <span>{item.last_price ?? "—"}</span>
            {!shared && item.observed_at && <small>{t.lastSeen(beijingTime(item.observed_at))}</small>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function ExcludedRegions({ excluded, open }: { excluded: Excluded[]; open?: boolean }) {
  const t = useText(TEXT);
  if (!excluded.length) return null;
  const groups = new Map<string, Excluded[]>();
  for (const item of excluded) groups.set(item.reason, [...(groups.get(item.reason) ?? []), item]);
  return (
    <details className="store-excluded" open={open || undefined}>
      <summary>
        <ChevronDown size={14} aria-hidden="true" />
        {t.excluded(excluded.length)}
      </summary>
      <dl>
        {[...groups].map(([reason, items]) => (
          <React.Fragment key={reason}>
            <dt>{REASON_NAMES[reason as Excluded["reason"]]}</dt>
            <dd>{items.some((item) => item.last_price) ? <LastPrices items={items} /> : <RegionNames items={items} />}</dd>
          </React.Fragment>
        ))}
      </dl>
    </details>
  );
}

export function StoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="store-link" href={href} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink size={13} aria-hidden="true" />
    </a>
  );
}
