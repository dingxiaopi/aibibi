import * as React from "react";
import { ChevronDown } from "lucide-react";
import type { AppDetailResponse, PlanBoard, RankedPrice } from "../../shared/app-prices";
import { money, signedPercent } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { MAX_EXTRA, parseExtra, realCost, yearlyPayback } from "../../shared/real-cost";
import { useText } from "../lib/i18n";
import type { Currency } from "../lib/app-store";
import { usePreference } from "../lib/use-preference";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { converted } from "@/components/app-prices";
import "./verdict.css";

const zh = {
  title: "算上溢价，还省多少？",
  region: "购买地区",
  extra: "溢价 + 汇损",
  hint: "填你买礼品卡、换汇实际多花的百分比；本站没有这类数据，默认按 0 计算。",
  invalid: `请填 0 到 ${MAX_EXTRA} 之间的数字，最多两位小数。`,
  paid: { month: "实际每月约", year: "实际每年约" },
  list: (price: string, extra: number) => `标价 ${price}${extra ? `，加 ${extra}%` : ""}`,
  saves: (region: string) => `比${region}一年净省`,
  costs: (region: string) => `比${region}一年多花`,
  even: (region: string) => `和${region}花费一样`,
  monthly: (amount: string) => `每月 ${amount}`,
  local: "一年要付的当地货币",
  localHint: { month: "标价 × 12", year: "一次付清" },
  untaxed: (region: string) => `${region}标价不含税，结账时另加，这里没有算进去。`,
  payback: "年付还是月付？",
  paybackFrom: (region: string, year: string, months: number, from: number) =>
    `${region}：年付 ${year} 约等于 ${months} 个月的月付，用满 ${from} 个月起年付更便宜。`,
  paybackNever: (region: string, year: string, month: string) =>
    `${region}：年付 ${year} 不比 12 个月的月付（每月 ${month}）便宜。`,
  paybackNote: "按同一地区的本币标价计算，不受汇率影响。",
};
const en: typeof zh = {
  title: "What is left after your extra costs?",
  region: "Buy in",
  extra: "Premium + FX loss",
  hint: "Enter the percentage you really lose on gift cards and currency exchange. This site has no such data, so it starts at 0.",
  invalid: `Enter a number from 0 to ${MAX_EXTRA}, with at most two decimals.`,
  paid: { month: "Real cost a month, about", year: "Real cost a year, about" },
  list: (price: string, extra: number) => `list price ${price}${extra ? `, plus ${extra}%` : ""}`,
  saves: (region: string) => `Net saving a year vs ${region}`,
  costs: (region: string) => `Extra a year vs ${region}`,
  even: (region: string) => `Same cost as ${region}`,
  monthly: (amount: string) => `${amount} a month`,
  local: "Local currency for a year",
  localHint: { month: "list price × 12", year: "one payment" },
  untaxed: (region: string) => `${region} list prices exclude tax, which is added at checkout and not counted here.`,
  payback: "Yearly or monthly?",
  paybackFrom: (region: string, year: string, months: number, from: number) =>
    `${region}: ${year} a year equals about ${months} monthly payments, so yearly is cheaper once you use it for ${from} months.`,
  paybackNever: (region: string, year: string, month: string) =>
    `${region}: ${year} a year is no cheaper than 12 months at ${month}.`,
  paybackNote: "From local list prices in the same region, unaffected by exchange rates.",
};
const TEXT: Dict<typeof zh> = { zh, en };

const pick = (v: { cny: number; usd: number }, currency: Currency) => (currency === "USD" ? v.usd : v.cny);
const localAmount = (value: number, code: string) =>
  `${code} ${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** The reader's own premium applied to one region's price, against the comparison region. */
export function RealCost({ board, base, currency }: { board: PlanBoard; base?: RankedPrice; currency: Currency }) {
  const t = useText(TEXT);
  const id = React.useId();
  const [saved, setSaved] = usePreference("bijia-extra-cost", "0");
  const [text, setText] = React.useState(saved === "0" ? "" : saved);
  // Folded so the ranking stays in reach; open for readers who have entered a premium before.
  const [opened, setOpened] = React.useState(saved !== "0");
  const [chosen, setChosen] = React.useState("");
  const { period } = board.plan;
  const options = board.prices.filter((p) => p.code !== base?.code);
  const target = options.find((p) => p.code === chosen) ?? options[0];
  if (!base || !target) return null;
  const extra = parseExtra(text);
  const result = extra === null ? null : realCost(base, target, period, extra);
  const year = result ? pick(result.year, currency) : 0;
  return (
    <details className="store-panel real-cost" open={opened} onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary>
        <h2>{t.title}</h2>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="real-cost-form">
        <div>
          <span id={`${id}-region`}>{t.region}</span>
          <Select value={target.code} onValueChange={setChosen}>
            <SelectTrigger aria-labelledby={`${id}-region`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {options.map((p) => (
                <SelectItem key={p.code} value={p.code}>
                  {p.name} · {converted(p, currency)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label>
          <span>{t.extra}</span>
          <span className="real-cost-input">
            <Input
              inputMode="decimal"
              value={text}
              placeholder="0"
              aria-invalid={extra === null}
              aria-describedby={`${id}-hint`}
              onChange={(e) => {
                setText(e.target.value);
                const value = parseExtra(e.target.value);
                if (value !== null) setSaved(String(value));
              }}
            />
            %
          </span>
        </label>
      </div>
      <p id={`${id}-hint`} className="store-caption" role={extra === null ? "alert" : undefined}>
        {extra === null ? t.invalid : t.hint}
      </p>
      {result && (
        <dl aria-live="polite">
          <div>
            <dt>{t.paid[period]}</dt>
            <dd>{money(pick(result.paid, currency), currency)}</dd>
            <small>{t.list(target.display_price, extra!)}</small>
          </div>
          <div data-tone={year > 0 ? "cheaper" : year < 0 ? "pricier" : undefined}>
            <dt>{year > 0 ? t.saves(base.name) : year < 0 ? t.costs(base.name) : t.even(base.name)}</dt>
            <dd>{money(Math.abs(year), currency)}</dd>
            <small>
              {period === "month" && `${t.monthly(money(Math.abs(pick(result.net, currency)), currency))} · `}
              {signedPercent(Math.round((-pick(result.net, currency) / pick(base, currency)) * 100))}
            </small>
          </div>
          <div>
            <dt>{t.local}</dt>
            <dd>{localAmount(result.local_year, target.currency)}</dd>
            <small>{t.localHint[period]}</small>
          </div>
        </dl>
      )}
      {target.tax && <p className="store-caption">{t.untaxed(target.name)}</p>}
    </details>
  );
}

/** From which month a yearly plan is the cheaper choice, in the cheapest and the comparison region. */
export function YearlyPayback({
  boards,
  board,
  base,
}: {
  boards: AppDetailResponse["plans"];
  board: PlanBoard;
  base?: RankedPrice;
}) {
  const t = useText(TEXT);
  const codes = [...new Set([board.lowest?.code, base?.code])];
  const rows = codes.flatMap((code) => (code && yearlyPayback(boards, board, code)) || []);
  if (!rows.length) return null;
  return (
    <section className="yearly-payback">
      <h2>{t.payback}</h2>
      {rows.map((r) => (
        <p key={r.region.code}>
          {r.from
            ? t.paybackFrom(r.region.name, r.year.display_price, r.months, r.from)
            : t.paybackNever(r.region.name, r.year.display_price, r.month.display_price)}
        </p>
      ))}
      <small>{t.paybackNote}</small>
    </section>
  );
}
