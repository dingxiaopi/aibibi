import * as React from "react";
import { Button } from "./ui/button";
import { ChevronDown, ExternalLink, X, ChevronRight } from "lucide-react";
import type { Excluded, PlanBoard, RankedPrice, RegionRef } from "../../shared/app-prices";
import type { PriceChange } from "../../shared/price-history";
import { beijingTime, money, signedPercent, taxLine, yearlySaving } from "../../shared/app-store-meta";
import { Link } from "@/components/link";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { REASON_NAMES, type Currency } from "../lib/app-store";
import { withTax } from "../../shared/region-tax";
import { useMyRegions } from "../lib/my-regions";
import { MyRegionStar } from "@/components/my-region-star";
import { PriceCard } from "@/components/price-card";
import { useNarrow } from "../lib/use-media";

export const converted = (price: RankedPrice, currency: Currency) =>
  money(currency === "USD" ? price.usd : price.cny, currency);

export function CurrencyToggle({ value, onChange }: { value: Currency; onChange: (value: Currency) => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={value}
      onValueChange={(next) => next && onChange(next as Currency)}
      aria-label="折算币种"
    >
      <ToggleGroupItem value="CNY">折合人民币</ToggleGroupItem>
      <ToggleGroupItem value="USD">折合美元</ToggleGroupItem>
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
  if (!price.tax) return null;
  const amount = currency === "USD" ? price.usd : price.cny;
  const range = withTax(amount, price.tax);
  if (compact && !range) return null;
  return (
    <small className="store-tax" data-compact={compact || undefined} title={price.tax.note}>
      {compact && range
        ? `含税约 ${money(range[0], currency)}–${money(range[1], currency)}`
        : taxLine(amount, price.tax, currency)}
    </small>
  );
}

/** Yearly plans: saving against twelve months of the monthly plan in the same region. */
export function YearlySaving({ price }: { price: RankedPrice }) {
  if (price.vs_monthly === null || price.vs_monthly === undefined) return null;
  return (
    <small
      className="store-yearly"
      data-tone={price.vs_monthly > 0 ? "cheaper" : price.vs_monthly < 0 ? "pricier" : undefined}
      title="同一地区本币标价：年付 ÷（月付 × 12）"
    >
      {yearlySaving(price.vs_monthly)}
    </small>
  );
}

/** Percent against the US price of the same plan; the US row is the reference. */
export function VsUs({ price }: { price: RankedPrice }) {
  if (price.code === "us") return <span className="store-delta">美区基准</span>;
  if (price.vs_us === null) return <span className="store-delta">—</span>;
  return (
    <span
      className="store-delta"
      data-tone={price.vs_us < 0 ? "cheaper" : price.vs_us > 0 ? "pricier" : undefined}
      title="相对美区同一套餐"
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
  const { lowest, highest } = board;
  const missing = board.excluded.find((r) => r.code === region?.code);
  if (!lowest) return null;
  return (
    <div className="store-summary">
      <div data-tone="cheaper">
        <span>最低价格</span>
        <strong>{converted(lowest, currency)}</strong>
        <small>
          <Link href={`/regions/${lowest.code}`}>{lowest.name}</Link> · {lowest.display_price}
          {lowest.tax && " · 不含税"}
        </small>
      </div>
      <div>
        <span>{region?.name}标价</span>
        <strong>{base ? converted(base, currency) : "—"}</strong>
        <small>
          {base
            ? `${base.display_price}${base.tax ? " · 不含税" : ""}`
            : missing
              ? REASON_NAMES[missing.reason]
              : "暂无可比价格"}
        </small>
      </div>
      <div>
        <span>最高价格</span>
        <strong>{highest ? converted(highest, currency) : "—"}</strong>
        <small>
          {highest ? (
            <>
              <Link href={`/regions/${highest.code}`}>{highest.name}</Link> · {highest.display_price}
            </>
          ) : (
            "只有一个地区有价格"
          )}
        </small>
      </div>
      <div data-tone="cheaper">
        <span>与最低价相差</span>
        <strong>
          {base ? money(currency === "USD" ? base.usd - lowest.usd : base.cny - lowest.cny, currency) : "—"}
        </strong>
        <small>{base ? `相对${base.name}标价` : "暂无可比价格"}</small>
      </div>
    </div>
  );
}

function Difference({ price, base }: { price: RankedPrice; base?: RankedPrice }) {
  if (!base?.cny) return <span className="store-delta">—</span>;
  if (price.code === base.code) return <span className="store-delta">基准</span>;
  const pct = Math.round((price.cny / base.cny - 1) * 100);
  return (
    <span
      className="store-delta"
      title={`相对${base.name}标价`}
      data-tone={pct < 0 ? "cheaper" : pct > 0 ? "pricier" : undefined}
    >
      {signedPercent(pct)}
    </span>
  );
}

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
  const dialog = React.useRef<HTMLDialogElement>(null);
  const { codes: mine } = useMyRegions();
  const [selected, setSelected] = React.useState<string>();
  const detail = prices.find((p) => p.code === selected);
  const changeDetail = selected ? changes?.get(selected) : undefined;
  const narrow = useNarrow();
  const max = Math.max(...prices.map((p) => (currency === "USD" ? p.usd : p.cny)), 1);
  if (!prices.length) return <p className="store-empty">没有符合条件的地区。</p>;
  const open = (code: string) => {
    setSelected(code);
    dialog.current?.showModal();
  };
  return (
    <>
      {narrow ? (
        <ol className="price-cards" aria-label={`共 ${total} 个地区，显示 ${prices.length} 个`}>
          {prices.map((price) => {
            const change = changes?.get(price.code);
            return (
              <li key={price.code}>
                <PriceCard
                  price={price}
                  currency={currency}
                  total={total}
                  mine={mine.includes(price.code)}
                  base={price.code === base?.code}
                  aside={<MyRegionStar code={price.code} name={price.name} />}
                  amount={
                    <Button
                      variant="ghost"
                      className="price-card-details"
                      aria-label={`${price.name} ${converted(price, currency)} 价格详情`}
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
                            title={`${beijingTime(change.at)} 调价：${change.from.display_price} → ${change.to.display_price}`}
                          >
                            {change.pct < 0 ? "降价" : "涨价"} {signedPercent(change.pct)}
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
                        相对{base.name} <Difference price={price} base={base} />
                      </span>
                    ) : undefined
                  }
                />
              </li>
            );
          })}
        </ol>
      ) : (
      <ol className="store-ranking" aria-label={`共 ${total} 个地区，显示 ${prices.length} 个`}>
        {prices.map((price) => {
          const value = currency === "USD" ? price.usd : price.cny;
          const change = changes?.get(price.code);
          return (
            <li
              key={price.code}
              data-base={price.code === base?.code || undefined}
              data-mark={price.mark ?? undefined}
              data-mine={mine.includes(price.code) || undefined}
            >
              <span className="store-rank">{price.rank}</span>
              <span className="store-region">
                <Link href={`/regions/${price.code}`}>{price.name}</Link>
                {mine.includes(price.code) && <span className="sr-only">（我的地区）</span>}
                <small>{price.currency}</small>
                {change && (
                  <small
                    className="store-change"
                    data-tone={change.pct < 0 ? "cheaper" : "pricier"}
                    title={`${beijingTime(change.at)} 调价：${change.from.display_price} → ${change.to.display_price}`}
                  >
                    {change.pct < 0 ? "降价" : "涨价"} {signedPercent(change.pct)}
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
                title="打开该地区 App Store 页面"
              >
                {price.display_price}
              </a>
              <span className="store-bar" aria-hidden="true">
                <i style={{ width: `${(value / max) * 100}%` }} />
              </span>
              <Button
                variant="ghost"
                className="store-converted"
                aria-label={`${price.name} ${converted(price, currency)} 价格详情`}
                onClick={() => open(price.code)}
              >
                {converted(price, currency)}
                <ChevronRight />
              </Button>
              <Difference price={price} base={base} />
              <span className="store-mark">
                {price.mark === "lowest" ? "最低" : price.mark === "highest" ? "最高" : ""}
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
              <Button variant="ghost" size="icon" aria-label="关闭详情" onClick={() => dialog.current?.close()}>
                <X />
              </Button>
            </header>
            <strong>{converted(detail, currency)}</strong>
            <p>
              本币标价 {detail.display_price} <TaxNote price={detail} currency={currency} />
            </p>
            {base && (
              <p>
                相对{base.name}标价 <Difference price={detail} base={base} />
              </p>
            )}
            {changeDetail && (
              <p>
                近期调价 {changeDetail.from.display_price} → {changeDetail.to.display_price}
              </p>
            )}
            <p>采集于 {beijingTime(detail.observed_at)}</p>
            <footer>
              <MyRegionStar code={detail.code} name={detail.name} label />
              <Button
                variant="outline"
                disabled={base?.code === detail.code}
                onClick={() => {
                  onSelect(detail.code);
                  dialog.current?.close();
                }}
              >
                {base?.code === detail.code ? "当前对比地区" : "设为对比地区"}
              </Button>
              <StoreLink href={detail.source_url}>查看 App Store</StoreLink>
            </footer>
          </>
        ) : (
          <Button onClick={() => dialog.current?.close()}>关闭</Button>
        )}
      </dialog>
    </>
  );
}

export function ExcludedRegions({ excluded }: { excluded: Excluded[] }) {
  if (!excluded.length) return null;
  const groups = new Map<string, Excluded[]>();
  for (const item of excluded) groups.set(item.reason, [...(groups.get(item.reason) ?? []), item]);
  return (
    <details className="store-excluded">
      <summary>
        <ChevronDown size={14} aria-hidden="true" />
        {excluded.length} 个地区未参与排行
      </summary>
      <dl>
        {[...groups].map(([reason, items]) => (
          <React.Fragment key={reason}>
            <dt>{REASON_NAMES[reason as Excluded["reason"]]}</dt>
            <dd>
              {items.map((item, index) => (
                <React.Fragment key={item.code}>
                  {index > 0 && "、"}
                  <Link href={`/regions/${item.code}`}>{item.name}</Link>
                  {item.observed_at && <small>（最后观察 {beijingTime(item.observed_at)}）</small>}
                </React.Fragment>
              ))}
            </dd>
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
