import * as React from "react";
import { Check, ExternalLink, Link2, MapPin, X } from "lucide-react";
import { AREAS, type RankedPrice, type RegionRef } from "../../shared/app-prices";
import { PERIOD_LABELS, money, tierLabel, tierSummary } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { LANG, LIST_SEP, pageHref, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { AREA_LABELS } from "@/components/region-picker";
import { hasPeriod, type Period, type TierResponse } from "../../shared/plan-tiers";
import {
  PLANNER_PATH,
  REASON_SHORT_I18N,
  parsePlannerQuery,
  plannerMeta,
  plannerQuery,
  plannerResult,
  statusText,
  type PlannerLine,
  type PlannerResult,
  type PlannerState,
} from "../../shared/planner";
import { SITE_NAME } from "../../shared/site";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { CurrencyToggle, TaxNote, converted } from "@/components/app-prices";
import { trackEvent } from "@/components/umami";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { APP_BRAND, useCurrency, usePageMeta, type Currency } from "../lib/app-store";
import { readMyRegions, useMyRegions } from "../lib/my-regions";
import { useApi } from "../lib/use-api";
import "./app-store.css";
import "./planner.css";

const PERIOD_NAMES = PERIOD_LABELS[LANG];
const REASON_SHORT = REASON_SHORT_I18N[LANG];
/** The planner's own address in the page's language. */
const PLANNER_HREF = pageHref(PLANNER_PATH);

const zh = {
  crumb: "省钱计算器",
  title: "AI 订阅省钱计算器",
  intro:
    "选档位、要用的几款 App、你能用的 App Store 地区和计费方式，算出每款 App 最便宜的地区、合计费用，以及和美区相比一年能省多少。只用近期采集成功的公开标价，不推算缺失的价格。",
  loading: "正在读取价格…",
  form: "计算条件",
  tier: "档位",
  billing: "付费方式",
  noYearly: (tier: string) => `${tier}没有年付套餐`,
  apps: "要用的 App",
  noPlan: (tier: string, period: string) => `没有${tier}${period}套餐`,
  heading: (tier: string, period: string) => `每款 App 最便宜的地区 · ${tier}${period}`,
  within: (n: number) => `只在你选的 ${n} 个地区里找最低价；`,
  anywhere: "在全部地区里找最低价；",
  caption: "按 App Store 标价折算后比较，美区为参照。每个价格都标出观察时间和来源页面。",
  noApps: "还没有选择 App，在上面点选要用的 App。",
  foot: (days: number, source: string, updated: string, at: string) =>
    `未上架、缺价、待核对、采集失败或超过 ${days} 天的价格不参与计算，也不推算；月付按同一价格 × 12 计一年，年付不由月付推算。折算使用 ${source} 汇率（${updated}），仅作比较，不等于实际扣款；美国、加拿大标价不含税，节省按标价计算。价格采集于 ${at}。能否在某个地区购买取决于你的 Apple 账户和付款方式。`,
  about: "数据说明",
  totals: "合计",
  periodTotal: (period: string) => `${period}合计`,
  counted: (n: number, left: number) => `${n} 款计入${left ? `，${left} 款没有可比价格不计入` : ""}`,
  yearTotal: "一年合计",
  monthTimes: "月付 × 12",
  yearlyPrice: "年付标价",
  usYear: "同样组合在美区一年",
  usCompared: (n: number, partial: boolean) => `${n} 款有美区价格${partial ? "，其余不参与对比" : ""}，标价不含税`,
  noUs: "美区没有可比价格",
  versus: (more: boolean) => `比美区一年${more ? "多花" : "能省"}`,
  pct: (pct: number, same: boolean) => `${pct}%${same ? "，美区已是最低" : ""}`,
  tierPeriod: (tier: string, period: string) => `${tier}${period}`,
  copied: "已复制链接",
  copy: "复制分享链接",
  exclTax: " · 不含税",
  storePage: "App Store 页面",
  planOf: (app: string) => `${app} 套餐`,
  cheapest: "最便宜：",
  usLowest: "美区就是最低价",
  usPrice: (price: string, amount: string) => `美区 ${price} · 约 ${amount}`,
  yearDiff: (more: boolean, amount: string) => `一年${more ? "多花" : "省"} ${amount}`,
  noUsLine: "美区暂无可比价格，不参与节省计算",
  notCounted: (text: string) => `${text}，不计入合计`,
  skipped: "你选的地区里不参与计算：",
  skippedItem: (region: string, reason: string) => `${region}（${reason}）`,
  regions: "你能用的地区",
  remove: (region: string) => `移除${region}`,
  anyRegion: (n: number) => `不限地区（全部 ${n} 个）`,
  choose: "选择地区",
  useMine: "用我的地区",
  clearRegions: "不限地区",
  dialogTitle: "你能用的 App Store 地区",
  dialogText: "只在勾选的地区里找最低价；一个都不选表示不限地区。",
  clear: "清空",
  done: (n: number) => `完成（${n || "不限"}）`,
  search: "搜索地区、代码或币种…",
  searchLabel: "搜索地区",
  other: "其他",
};
const en: typeof zh = {
  crumb: "Savings planner",
  title: "AI subscription savings planner",
  intro:
    "Pick a tier, the apps you use, the App Store regions you can buy in and the billing period: see each app's cheapest region, the total, and how much a year you save against the US. Only recent, successfully collected list prices are used; missing prices are never estimated.",
  loading: "Loading prices…",
  form: "Planner settings",
  tier: "Tier",
  billing: "Billing",
  noYearly: (tier: string) => `The ${tier} has no yearly plans`,
  apps: "Apps you use",
  noPlan: (tier: string, period: string) => `No ${period} ${tier} plan`,
  heading: (tier: string, period: string) => `Each app's cheapest region · ${tier}, ${period}`,
  within: (n: number) => `Searching only the ${n} regions you chose; `,
  anywhere: "Searching every region; ",
  caption: "compared by converted App Store list price, with the US as reference. Every price shows its observation time and source page.",
  noApps: "No app chosen yet; pick the apps you use above.",
  foot: (days: number, source: string, updated: string, at: string) =>
    `Prices not offered, missing, needing review, failed or older than ${days} days are left out and never estimated. A monthly plan counts 12 × its price for a year; yearly prices are never derived from monthly ones. Conversions use ${source} exchange rates (${updated}), for comparison only, not the amount charged; US and Canadian list prices exclude tax and savings use list prices. Prices collected ${at}. Whether you can buy in a region depends on your Apple Account and payment method. `,
  about: "About the data",
  totals: "Totals",
  periodTotal: (period: string) => `Total, ${period}`,
  counted: (n: number, left: number) =>
    `${n} ${n === 1 ? "app" : "apps"} counted${left ? `; ${left} without a comparable price left out` : ""}`,
  yearTotal: "Total a year",
  monthTimes: "monthly × 12",
  yearlyPrice: "yearly list price",
  usYear: "Same set in the US, a year",
  usCompared: (n: number, partial: boolean) =>
    `${n} ${n === 1 ? "app has" : "apps have"} a US price${partial ? "; the rest are not compared" : ""}; excl. tax`,
  noUs: "No comparable US price",
  versus: (more: boolean) => (more ? "Extra a year vs the US" : "Saved a year vs the US"),
  pct: (pct: number, same: boolean) => `${pct}%${same ? "; the US is already the lowest" : ""}`,
  tierPeriod: (tier: string, period: string) => `${tier}, ${period}`,
  copied: "Link copied",
  copy: "Copy share link",
  exclTax: " · excl. tax",
  storePage: "App Store page",
  planOf: (app: string) => `${app} plan`,
  cheapest: "Cheapest: ",
  usLowest: "The US is the cheapest",
  usPrice: (price: string, amount: string) => `US ${price} · about ${amount}`,
  yearDiff: (more: boolean, amount: string) => (more ? `${amount} more a year` : `Save ${amount} a year`),
  noUsLine: "No comparable US price; not in the savings",
  notCounted: (text: string) => `${text}; not counted in the total`,
  skipped: "Left out in your regions: ",
  skippedItem: (region: string, reason: string) => `${region} (${reason})`,
  regions: "Regions you can use",
  remove: (region: string) => `Remove ${region}`,
  anyRegion: (n: number) => `Any region (all ${n})`,
  choose: "Choose regions",
  useMine: "Use my regions",
  clearRegions: "Any region",
  dialogTitle: "App Store regions you can use",
  dialogText: "The cheapest price is searched only in the ticked regions; none ticked means any region.",
  clear: "Clear",
  done: (n: number) => `Done (${n || "any"})`,
  search: "Search regions, codes or currencies…",
  searchLabel: "Search regions",
  other: "Other",
};
const TEXT: Dict<typeof zh> = { zh, en };

const pick = (v: { cny: number; usd: number }, currency: Currency) => (currency === "USD" ? v.usd : v.cny);

/** The planner state follows the address bar, so back/forward and shared links restore it. */
function usePlannerState() {
  const [state, setState] = React.useState(() => {
    const parsed = parsePlannerQuery(location.search);
    // A fresh visit starts from the reader's saved regions; shared links keep their own choice.
    return location.search ? parsed : { ...parsed, regions: readMyRegions() };
  });
  React.useEffect(() => {
    const read = () => setState(parsePlannerQuery(location.search));
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, []);
  const update = React.useCallback((next: PlannerState) => {
    setState(next);
    history.replaceState(history.state, "", PLANNER_HREF + plannerQuery(next));
  }, []);
  return [state, update] as const;
}

export function StorePlanner() {
  const t = useText(TEXT);
  const [state, setState] = usePlannerState();
  const { data, error, retry } = useApi<TierResponse>(`/api/tiers/${state.tier}`);
  const [currency, setCurrency] = useCurrency();
  const ready = data && data.tier.id === state.tier ? data : null;
  const result = React.useMemo(() => (ready ? plannerResult(ready, state) : null), [ready, state]);
  usePageMeta(plannerMeta(result, ready?.tier.name, LANG));
  // Keep the address bar canonical once unknown apps, regions or plans are dropped.
  React.useEffect(() => {
    if (!result) return;
    const query = plannerQuery(result.state);
    if (location.pathname === PLANNER_HREF && query !== location.search)
      history.replaceState(history.state, "", PLANNER_HREF + query);
  }, [result]);

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.crumb}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </div>
      {!ready ? (
        error ? (
          <RequestError message={error} retry={retry} />
        ) : (
          <PageSkeleton variant="table" label={t.loading} />
        )
      ) : (
        result && (
          <Planner
            data={ready}
            result={result}
            state={result.state}
            onChange={setState}
            currency={currency}
            onCurrency={setCurrency}
          />
        )
      )}
    </>
  );
}

function Planner({
  data,
  result,
  state,
  onChange,
  currency,
  onCurrency,
}: {
  data: TierResponse;
  result: PlannerResult;
  state: PlannerState;
  onChange: (next: PlannerState) => void;
  currency: Currency;
  onCurrency: (value: Currency) => void;
}) {
  const t = useText(TEXT);
  const tierName = tierLabel(data.tier, LANG);
  const years = hasPeriod(data, "year");
  const chosen = new Set(state.picks.map((p) => p.app));
  const setApps = (ids: string[]) =>
    onChange({
      ...state,
      // Config order keeps shared links stable whatever order the apps were clicked in.
      picks: data.apps
        .filter((a) => ids.includes(a.app.id))
        .map((a) => state.picks.find((p) => p.app === a.app.id) ?? { app: a.app.id, plan: null }),
    });
  const setPlan = (app: string, plan: string, first: boolean) =>
    onChange({ ...state, picks: state.picks.map((p) => (p.app === app ? { app, plan: first ? null : plan } : p)) });
  const inPeriod = (id: string) =>
    data.apps.find((a) => a.app.id === id)?.plans.some((b) => b.plan.period === state.period) ?? false;

  return (
    <>
      <section className="planner-form" aria-label={t.form}>
        <div className="planner-field">
          <span className="planner-label">{t.tier}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={state.tier}
            onValueChange={(tier) => tier && onChange({ ...state, tier })}
            aria-label={t.tier}
          >
            {data.tiers.map((x) => (
              <ToggleGroupItem key={x.id} value={x.id} title={tierSummary(x, LANG)}>
                {x.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="planner-label">{t.billing}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={state.period}
            onValueChange={(period) => period && onChange({ ...state, period: period as Period })}
            aria-label={t.billing}
          >
            <ToggleGroupItem value="month">{PERIOD_NAMES.month}</ToggleGroupItem>
            <ToggleGroupItem value="year" disabled={!years && state.period !== "year"} title={years ? undefined : t.noYearly(tierName)}>
              {PERIOD_NAMES.year}
            </ToggleGroupItem>
          </ToggleGroup>
          <CurrencyToggle value={currency} onChange={onCurrency} />
        </div>
        <div className="planner-field">
          <span className="planner-label">{t.apps}</span>
          <ToggleGroup
            type="multiple"
            variant="outline"
            size="sm"
            spacing={1}
            value={[...chosen]}
            onValueChange={setApps}
            aria-label={t.apps}
            className="planner-apps"
          >
            {data.apps.map(({ app }) => (
              <ToggleGroupItem
                key={app.id}
                value={app.id}
                data-muted={!inPeriod(app.id) || undefined}
                title={inPeriod(app.id) ? undefined : t.noPlan(tierName, PERIOD_NAMES[state.period])}
              >
                <BrandIcon category={APP_BRAND[app.id]} size={15} />
                {app.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <RegionField
          regions={data.regions}
          selected={result.regions}
          onChange={(regions) => onChange({ ...state, regions })}
        />
      </section>

      <Summary data={data} result={result} currency={currency} />

      <section className="store-section">
        <h2>
          {t.heading(tierName, PERIOD_NAMES[state.period])}
        </h2>
        <p className="store-caption">
          {result.regions.length ? t.within(result.regions.length) : t.anywhere}
          {t.caption}
        </p>
        {result.lines.length ? (
          <ul className="planner-lines">
            {result.lines.map((line) => (
              <Line
                key={line.app.id}
                line={line}
                data={data}
                period={state.period}
                regions={result.regions.length}
                currency={currency}
                onPlan={setPlan}
              />
            ))}
          </ul>
        ) : (
          <p className="store-empty">{t.noApps}</p>
        )}
      </section>
      <p className="store-caption">
        {t.foot(data.stale_days, data.fx.source, data.fx.updated_at, beijingTime(data.collected_at))}
        <Link href="/about">{t.about}</Link>
      </p>
    </>
  );
}

function Summary({ data, result, currency }: { data: TierResponse; result: PlannerResult; currency: Currency }) {
  const t = useText(TEXT);
  const { totals, lines, state } = result;
  const [copied, setCopied] = React.useState(false);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      trackEvent("planner_share");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard unavailable; the address bar still holds the link. */
    }
  };
  const left = lines.length - totals.counted;
  const saving = pick(totals.saving_year, currency);
  return (
    <section className="planner-summary" aria-label={t.totals}>
      <div>
        <span>{t.periodTotal(PERIOD_NAMES[state.period])}</span>
        <strong>{totals.counted ? money(pick(totals.period, currency), currency) : "—"}</strong>
        <small>{t.counted(totals.counted, left)}</small>
      </div>
      <div>
        <span>{t.yearTotal}</span>
        <strong>{totals.counted ? money(pick(totals.year, currency), currency) : "—"}</strong>
        <small>{state.period === "month" ? t.monthTimes : t.yearlyPrice}</small>
      </div>
      <div>
        <span>{t.usYear}</span>
        <strong>{totals.compared ? money(pick(totals.us_year, currency), currency) : "—"}</strong>
        <small>{totals.compared ? t.usCompared(totals.compared, totals.compared < totals.counted) : t.noUs}</small>
      </div>
      <div data-kind="saving" data-tone={saving > 0 ? "cheaper" : saving < 0 ? "pricier" : undefined}>
        <span>{t.versus(saving < 0)}</span>
        <strong>{totals.compared ? money(Math.abs(saving), currency) : "—"}</strong>
        <small>
          {totals.saving_pct !== null && totals.compared
            ? t.pct(Math.abs(totals.saving_pct), saving === 0)
            : t.tierPeriod(tierLabel(data.tier, LANG), PERIOD_NAMES[state.period])}
        </small>
      </div>
      <Button variant="outline" size="sm" className="planner-share" onClick={share}>
        {copied ? <Check /> : <Link2 />}
        {copied ? t.copied : t.copy}
      </Button>
    </section>
  );
}

function Price({ price, currency, label }: { price: RankedPrice; currency: Currency; label?: string }) {
  const t = useText(TEXT);
  return (
    <div className="planner-price">
      <span className="planner-region">
        {label}
        <Link href={`/regions/${price.code}`}>{price.name}</Link>
      </span>
      <strong className="tier-amount">{converted(price, currency)}</strong>
      <span className="store-local">
        {price.display_price}
        {price.tax && t.exclTax}
      </span>
      <TaxNote price={price} currency={currency} compact />
      <span className="planner-source">
        <time dateTime={price.observed_at}>{beijingTime(price.observed_at)}</time>
        <a href={price.source_url} target="_blank" rel="noreferrer">
          {t.storePage} <ExternalLink size={11} aria-hidden="true" />
        </a>
      </span>
    </div>
  );
}

function Line({
  line,
  data,
  period,
  regions,
  currency,
  onPlan,
}: {
  line: PlannerLine;
  data: TierResponse;
  period: Period;
  regions: number;
  currency: Currency;
  onPlan: (app: string, plan: string, first: boolean) => void;
}) {
  const t = useText(TEXT);
  const { app, plan, best, us, saving, options, skipped } = line;
  const amount = saving ? pick(saving, currency) : null;
  return (
    <li className="planner-line" data-empty={!best || undefined}>
      <header>
        <BrandIcon category={APP_BRAND[app.id]} size={22} />
        <div>
          <h3>
            <Link href={`/apps/${app.id}`}>{app.name}</Link>
          </h3>
          {plan && options.length > 1 ? (
            <Select value={plan.id} onValueChange={(id) => onPlan(app.id, id, id === options[0].id)}>
              <SelectTrigger size="sm" aria-label={t.planOf(app.name)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {options.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {planName(o)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : plan ? (
            <Link href={`/apps/${app.id}/${plan.id}`} className="tier-plan">
              {planName(plan)}
            </Link>
          ) : null}
        </div>
      </header>
      {best ? (
        <>
          <Price price={best} currency={currency} label={t.cheapest} />
          <div className="planner-us">
            {us ? (
              best.code === "us" ? (
                <span className="store-delta">{t.usLowest}</span>
              ) : (
                <>
                  <span className="store-none">{t.usPrice(us.display_price, converted(us, currency))}</span>
                  {amount !== null && (
                    <span className="store-delta" data-tone={amount > 0 ? "cheaper" : amount < 0 ? "pricier" : undefined}>
                      {t.yearDiff(amount < 0, money(Math.abs(amount), currency))}
                    </span>
                  )}
                </>
              )
            ) : (
              <span className="store-none">{t.noUsLine}</span>
            )}
          </div>
        </>
      ) : (
        <p className="store-none">{t.notCounted(statusText(line, data.tier.name, period, regions, LANG))}</p>
      )}
      {skipped.length > 0 && (
        <p className="planner-skipped">
          {t.skipped}
          {skipped.map((e) => t.skippedItem(e.name, REASON_SHORT[e.reason])).join(LIST_SEP)}
        </p>
      )}
    </li>
  );
}

/** In-page choice of the regions the reader can buy in; empty means every region. */
function RegionField({
  regions,
  selected,
  onChange,
}: {
  regions: RegionRef[];
  selected: string[];
  onChange: (codes: string[]) => void;
}) {
  const t = useText(TEXT);
  const [open, setOpen] = React.useState(false);
  const { codes: saved } = useMyRegions();
  const mine = saved.filter((c) => regions.some((r) => r.code === c));
  const name = (code: string) => regions.find((r) => r.code === code)?.name ?? code;
  const ordered = (codes: string[]) => regions.map((r) => r.code).filter((c) => codes.includes(c));
  const same = mine.length > 0 && mine.length === selected.length && mine.every((c) => selected.includes(c));
  return (
    <div className="planner-field">
      <span className="planner-label">{t.regions}</span>
      <div className="planner-regions">
        {selected.length ? (
          selected.map((code) => (
            <span key={code} className="planner-chip">
              {name(code)}
              <button type="button" aria-label={t.remove(name(code))} onClick={() => onChange(selected.filter((c) => c !== code))}>
                <X size={12} />
              </button>
            </span>
          ))
        ) : (
          <span className="store-none">{t.anyRegion(regions.length)}</span>
        )}
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <MapPin />
          {t.choose}
        </Button>
        {mine.length > 0 && !same && (
          <Button variant="outline" size="sm" onClick={() => onChange(ordered(mine))}>
            {t.useMine}
          </Button>
        )}
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            {t.clearRegions}
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="planner-dialog sm:max-w-[560px]">
          <DialogTitle>{t.dialogTitle}</DialogTitle>
          <DialogDescription>{t.dialogText}</DialogDescription>
          {open && (
            <RegionChecklist regions={regions} selected={selected} onChange={(codes) => onChange(ordered(codes))} />
          )}
          <div className="planner-dialog-actions">
            <Button variant="ghost" size="sm" onClick={() => onChange([])} disabled={!selected.length}>
              {t.clear}
            </Button>
            <Button size="sm" onClick={() => setOpen(false)}>
              {t.done(selected.length)}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RegionChecklist({
  regions,
  selected,
  onChange,
}: {
  regions: RegionRef[];
  selected: string[];
  onChange: (codes: string[]) => void;
}) {
  const t = useText(TEXT);
  const [query, setQuery] = React.useState("");
  const text = query.trim().toLowerCase();
  const match = (r: RegionRef) =>
    !text || [r.name, r.code, r.currency].some((f) => f.toLowerCase().includes(text));
  const toggle = (code: string, on: boolean) =>
    onChange(on ? [...selected, code] : selected.filter((c) => c !== code));
  return (
    <>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t.search}
        aria-label={t.searchLabel}
      />
      <div className="planner-checklist">
        {[...AREAS, null].map((area) => {
          const items = regions.filter((r) => r.area === area && match(r));
          if (!items.length) return null;
          return (
            <fieldset key={area ?? "other"}>
              <legend>{area ? AREA_LABELS[area] : t.other}</legend>
              {items.map((r) => (
                <label key={r.code}>
                  <Checkbox checked={selected.includes(r.code)} onCheckedChange={(on) => toggle(r.code, on === true)} />
                  {r.name}
                  <small>{r.currency}</small>
                </label>
              ))}
            </fieldset>
          );
        })}
      </div>
    </>
  );
}
