import * as React from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { exclTax, planName } from "../../shared/app-store-meta";
import { priceKey, pricesOf } from "../lib/region-prices";
import type { AppsResponse, PlanBoard, RankedPrice, RegionDetailResponse } from "../../shared/app-prices";
import type { Dict } from "../../shared/i18n";
import {
  REGION_CHANGE_STEPS,
  REGION_CHANGE_URL,
  WORTH_LABELS,
  homeVerdictText,
  homeVerdicts,
  savedText,
  verdict,
  verdictCaveat,
  verdictPlanName,
  verdictText,
  type Worth,
} from "../../shared/verdict";
import { giftCardText } from "../../shared/payment-methods";
import { LANG, LIST_SEP, showTime, useText } from "../lib/i18n";
import { APP_BRAND, type Currency } from "../lib/app-store";
import { BrandIcon } from "@/components/brand-icon";
import { Link } from "@/components/link";
import { Button } from "@/components/ui/button";
import { StoreLink, converted } from "@/components/app-prices";
import "./verdict.css";

/** Plans listed before "show more", biggest saving first. */
const WORTH_SHOWN = 6;

const zh = {
  more: (n: number) => `显示其余 ${n} 个`,
  maybe: "已有该区账户再考虑：",
  no: "不建议为它换区：",
  foot: "只按标价计算，没算礼品卡溢价和汇损。",
  rule: "判断标准",
  next: "其次：",
  pay: "怎么付款：",
  guide: "购买教程",
  copy: "复制结论",
  copied: "已复制",
  observed: (day: string) => `App Store 标价，${day} 看到`,
};
const en: typeof zh = {
  more: (n: number) => `Show ${n} more`,
  maybe: "Only if you already have an account there: ",
  no: "Not worth changing region for: ",
  foot: "From list prices only; gift card premiums and exchange losses are not included. ",
  rule: "How this is judged",
  next: "Next cheapest: ",
  pay: "Paying: ",
  guide: "How to buy",
  copy: "Copy",
  copied: "Copied",
  observed: (day: string) => `App Store list prices, observed ${day}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

export function WorthBadge({ worth }: { worth: Worth }) {
  return (
    <span className="worth-badge" data-worth={worth}>
      {WORTH_LABELS[LANG][worth]}
    </span>
  );
}

/**
 * Home page answer: which monthly plans are worth buying in another region. Against
 * the US unless another region's prices are given.
 */
export function HomeVerdict({
  data,
  currency,
  base,
}: {
  data: AppsResponse;
  currency: Currency;
  base?: RegionDetailResponse | null;
}) {
  const t = useText(TEXT);
  const prices = base && pricesOf(base);
  const [all, setAll] = React.useState(false);
  const rows = homeVerdicts(data, prices ? (app, plan) => prices.get(priceKey(app, plan.id)) : undefined);
  if (!rows.length) return null;
  const { title, intro } = homeVerdictText(rows, LANG, base?.region.name);
  const worth = rows.filter((r) => r.verdict.worth === "worth");
  const names = (levels: Worth[]) =>
    rows
      .filter((r) => levels.includes(r.verdict.worth))
      .map((r, i) => (
        <span key={`${r.app.id}/${r.plan.id}`}>
          {i > 0 && LIST_SEP}
          <Link href={`/apps/${r.app.id}/${r.plan.id}`}>{verdictPlanName(r.plan, LANG)}</Link>
        </span>
      ));
  const maybe = names(["maybe"]);
  const no = names(["no", "none"]);
  return (
    <section className="store-panel home-verdict" aria-labelledby="home-verdict-title">
      <h2 id="home-verdict-title">{title}</h2>
      <p>{intro}</p>
      {worth.length > 0 && (
        <ul>
          {(all ? worth : worth.slice(0, WORTH_SHOWN)).map(({ app, plan, lowest, verdict: v }) => (
            <li key={`${app.id}/${plan.id}`}>
              <Link href={`/apps/${app.id}/${plan.id}`}>
                <BrandIcon category={APP_BRAND[app.id]} size={20} />
                <span>
                  <b>{verdictPlanName(plan, LANG)}</b>
                  <small>{lowest.name}</small>
                </span>
                <strong>
                  {savedText(v, plan.period, currency, LANG)}
                  <small>-{v.pct}%</small>
                </strong>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!all && worth.length > WORTH_SHOWN && (
        <Button variant="outline" size="sm" onClick={() => setAll(true)}>
          {t.more(worth.length - WORTH_SHOWN)}
        </Button>
      )}
      {maybe.length > 0 && (
        <p className="home-verdict-rest">
          <b>{t.maybe}</b>
          {maybe}
        </p>
      )}
      {no.length > 0 && (
        <p className="home-verdict-rest">
          <b>{t.no}</b>
          {no}
        </p>
      )}
      <p className="store-caption">
        {t.foot}
        <Link href="/about">{t.rule}</Link>
      </p>
    </section>
  );
}

/** The verdict as plain text for a chat: both prices, the caveat, the observation day and the page. */
function CopyVerdict({ text }: { text: string[] }) {
  const t = useText(TEXT);
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText([...text.filter(Boolean), location.origin + location.pathname].join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard unavailable; the text is on the page. */
    }
  };
  return (
    <Button variant="ghost" size="sm" onClick={copy}>
      {copied ? <Check /> : <Copy />}
      {copied ? t.copied : t.copy}
    </Button>
  );
}

/** Plan page answer: buy in the cheapest region instead of the comparison region, or not. */
export function PlanVerdict({ board, base, currency }: { board: PlanBoard; base?: RankedPrice; currency: Currency }) {
  const t = useText(TEXT);
  const { plan, lowest } = board;
  const v = verdict(base, lowest, plan.period);
  if (!v || !base || !lowest) return null;
  const names = { base: base.name, lowest: lowest.name };
  const next = board.prices.filter((p) => p.code !== lowest.code && p.cny < base.cny).slice(0, 2);
  const steps = REGION_CHANGE_STEPS[LANG];
  const act = v.worth === "worth" || v.worth === "maybe";
  return (
    <section className="store-panel plan-verdict" data-worth={v.worth}>
      <div className="plan-verdict-head">
        <WorthBadge worth={v.worth} />
        <CopyVerdict
          text={[
            `${planName(plan, LANG)}${LANG === "en" ? ": " : "："}${verdictText(v, names, plan.period, currency, LANG)}`,
            `${lowest.name} ${lowest.display_price}${lowest.tax ? exclTax(LANG) : ""} · ${base.name} ${base.display_price}${base.tax ? exclTax(LANG) : ""}`,
            verdictCaveat(v, names, LANG),
            t.observed(showTime(lowest.observed_at).slice(0, 10)),
          ]}
        />
      </div>
      <p className="plan-verdict-text">{verdictText(v, names, plan.period, currency, LANG)}</p>
      {v.worth !== "none" && <p>{verdictCaveat(v, names, LANG)}</p>}
      {act && next.length > 0 && (
        <p>
          {t.next}
          {next.map((p, i) => (
            <span key={p.code}>
              {i > 0 && LIST_SEP}
              <Link href={`/regions/${p.code}`}>{p.name}</Link> {converted(p, currency)}
            </span>
          ))}
        </p>
      )}
      {act && (
        <p>
          <b>{t.pay}</b>
          {giftCardText(board, LANG)} <Link href="/guide">{t.guide}</Link>
        </p>
      )}
      {act && (
        <p>
          <b>{steps.title}</b> {steps.steps.join(LANG === "en" ? " " : "")}{" "}
          <StoreLink href={REGION_CHANGE_URL[LANG]}>{steps.source}</StoreLink>
        </p>
      )}
    </section>
  );
}
