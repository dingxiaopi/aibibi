import * as React from "react";
import { Check, ExternalLink, Link2, MapPin, X } from "lucide-react";
import { AREAS, AREA_NAMES, type RankedPrice, type RegionRef } from "../../shared/app-prices";
import { beijingTime, money, planName } from "../../shared/app-store-meta";
import { hasPeriod, type Period, type TierResponse } from "../../shared/plan-tiers";
import {
  PERIOD_NAMES,
  PLANNER_PATH,
  REASON_SHORT,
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
    history.replaceState(history.state, "", PLANNER_PATH + plannerQuery(next));
  }, []);
  return [state, update] as const;
}

export function StorePlanner() {
  const [state, setState] = usePlannerState();
  const { data, error, retry } = useApi<TierResponse>(`/api/tiers/${state.tier}`);
  const [currency, setCurrency] = useCurrency();
  const ready = data && data.tier.id === state.tier ? data : null;
  const result = React.useMemo(() => (ready ? plannerResult(ready, state) : null), [ready, state]);
  usePageMeta(plannerMeta(result, ready?.tier.name));
  // Keep the address bar canonical once unknown apps, regions or plans are dropped.
  React.useEffect(() => {
    if (!result) return;
    const query = plannerQuery(result.state);
    if (location.pathname === PLANNER_PATH && query !== location.search)
      history.replaceState(history.state, "", PLANNER_PATH + query);
  }, [result]);

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>省钱计算器
      </div>
      <div className="catalog-page-title">
        <h1>AI 订阅省钱计算器</h1>
        <p>
          选档位、要用的几款 App、你能用的 App Store 地区和计费方式，算出每款 App
          最便宜的地区、合计费用，以及和美区相比一年能省多少。只用近期采集成功的公开标价，不推算缺失的价格。
        </p>
      </div>
      {!ready ? (
        error ? (
          <RequestError message={error} retry={retry} />
        ) : (
          <PageSkeleton variant="table" label="正在读取价格…" />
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
      <section className="planner-form" aria-label="计算条件">
        <div className="planner-field">
          <span className="planner-label">档位</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={state.tier}
            onValueChange={(tier) => tier && onChange({ ...state, tier })}
            aria-label="档位"
          >
            {data.tiers.map((t) => (
              <ToggleGroupItem key={t.id} value={t.id} title={t.summary}>
                {t.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="planner-label">付费方式</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={state.period}
            onValueChange={(period) => period && onChange({ ...state, period: period as Period })}
            aria-label="付费方式"
          >
            <ToggleGroupItem value="month">月付</ToggleGroupItem>
            <ToggleGroupItem value="year" disabled={!years && state.period !== "year"} title={years ? undefined : `${data.tier.name}档没有年付套餐`}>
              年付
            </ToggleGroupItem>
          </ToggleGroup>
          <CurrencyToggle value={currency} onChange={onCurrency} />
        </div>
        <div className="planner-field">
          <span className="planner-label">要用的 App</span>
          <ToggleGroup
            type="multiple"
            variant="outline"
            size="sm"
            spacing={1}
            value={[...chosen]}
            onValueChange={setApps}
            aria-label="要用的 App"
            className="planner-apps"
          >
            {data.apps.map(({ app }) => (
              <ToggleGroupItem
                key={app.id}
                value={app.id}
                data-muted={!inPeriod(app.id) || undefined}
                title={inPeriod(app.id) ? undefined : `没有${data.tier.name}档${PERIOD_NAMES[state.period]}套餐`}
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
          每款 App 最便宜的地区 · {data.tier.name}档{PERIOD_NAMES[state.period]}
        </h2>
        <p className="store-caption">
          {result.regions.length ? `只在你选的 ${result.regions.length} 个地区里找最低价；` : "在全部地区里找最低价；"}
          按 App Store 标价折算后比较，美区为参照。每个价格都标出观察时间和来源页面。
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
          <p className="store-empty">还没有选择 App，在上面点选要用的 App。</p>
        )}
      </section>
      <p className="store-caption">
        未上架、缺价、待核对、采集失败或超过 {data.stale_days} 天的价格不参与计算，也不推算；月付按同一价格 × 12
        计一年，年付不由月付推算。折算使用 {data.fx.source} 汇率（{data.fx.updated_at}），仅作比较，不等于实际扣款；
        美国、加拿大标价不含税，节省按标价计算。价格采集于 {beijingTime(data.collected_at)}。能否在某个地区购买取决于你的
        Apple 账户和付款方式。<Link href="/about">数据说明</Link>
      </p>
    </>
  );
}

function Summary({ data, result, currency }: { data: TierResponse; result: PlannerResult; currency: Currency }) {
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
    <section className="planner-summary" aria-label="合计">
      <div>
        <span>{PERIOD_NAMES[state.period]}合计</span>
        <strong>{totals.counted ? money(pick(totals.period, currency), currency) : "—"}</strong>
        <small>
          {totals.counted} 款计入{left ? `，${left} 款没有可比价格不计入` : ""}
        </small>
      </div>
      <div>
        <span>一年合计</span>
        <strong>{totals.counted ? money(pick(totals.year, currency), currency) : "—"}</strong>
        <small>{state.period === "month" ? "月付 × 12" : "年付标价"}</small>
      </div>
      <div>
        <span>同样组合在美区一年</span>
        <strong>{totals.compared ? money(pick(totals.us_year, currency), currency) : "—"}</strong>
        <small>
          {totals.compared
            ? `${totals.compared} 款有美区价格${totals.compared < totals.counted ? "，其余不参与对比" : ""}，标价不含税`
            : "美区没有可比价格"}
        </small>
      </div>
      <div data-kind="saving" data-tone={saving > 0 ? "cheaper" : saving < 0 ? "pricier" : undefined}>
        <span>比美区一年{saving < 0 ? "多花" : "能省"}</span>
        <strong>{totals.compared ? money(Math.abs(saving), currency) : "—"}</strong>
        <small>
          {totals.saving_pct !== null && totals.compared
            ? `${Math.abs(totals.saving_pct)}%${saving === 0 ? "，美区已是最低" : ""}`
            : `${data.tier.name}档${PERIOD_NAMES[state.period]}`}
        </small>
      </div>
      <Button variant="outline" size="sm" className="planner-share" onClick={share}>
        {copied ? <Check /> : <Link2 />}
        {copied ? "已复制链接" : "复制分享链接"}
      </Button>
    </section>
  );
}

function Price({ price, currency, label }: { price: RankedPrice; currency: Currency; label?: string }) {
  return (
    <div className="planner-price">
      <span className="planner-region">
        {label}
        <Link href={`/regions/${price.code}`}>{price.name}</Link>
      </span>
      <strong className="tier-amount">{converted(price, currency)}</strong>
      <span className="store-local">
        {price.display_price}
        {price.tax && " · 不含税"}
      </span>
      <TaxNote price={price} currency={currency} compact />
      <span className="planner-source">
        <time dateTime={price.observed_at}>{beijingTime(price.observed_at)}</time>
        <a href={price.source_url} target="_blank" rel="noreferrer">
          App Store 页面 <ExternalLink size={11} aria-hidden="true" />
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
              <SelectTrigger size="sm" aria-label={`${app.name} 套餐`}>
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
          <Price price={best} currency={currency} label="最便宜：" />
          <div className="planner-us">
            {us ? (
              best.code === "us" ? (
                <span className="store-delta">美区就是最低价</span>
              ) : (
                <>
                  <span className="store-none">
                    美区 {us.display_price} · 约 {converted(us, currency)}
                  </span>
                  {amount !== null && (
                    <span className="store-delta" data-tone={amount > 0 ? "cheaper" : amount < 0 ? "pricier" : undefined}>
                      一年{amount < 0 ? "多花" : "省"} {money(Math.abs(amount), currency)}
                    </span>
                  )}
                </>
              )
            ) : (
              <span className="store-none">美区暂无可比价格，不参与节省计算</span>
            )}
          </div>
        </>
      ) : (
        <p className="store-none">{statusText(line, data.tier.name, period, regions)}，不计入合计</p>
      )}
      {skipped.length > 0 && (
        <p className="planner-skipped">
          你选的地区里不参与计算：
          {skipped.map((e) => `${e.name}（${REASON_SHORT[e.reason]}）`).join("、")}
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
  const [open, setOpen] = React.useState(false);
  const { codes: saved } = useMyRegions();
  const mine = saved.filter((c) => regions.some((r) => r.code === c));
  const name = (code: string) => regions.find((r) => r.code === code)?.name ?? code;
  const ordered = (codes: string[]) => regions.map((r) => r.code).filter((c) => codes.includes(c));
  const same = mine.length > 0 && mine.length === selected.length && mine.every((c) => selected.includes(c));
  return (
    <div className="planner-field">
      <span className="planner-label">你能用的地区</span>
      <div className="planner-regions">
        {selected.length ? (
          selected.map((code) => (
            <span key={code} className="planner-chip">
              {name(code)}
              <button type="button" aria-label={`移除${name(code)}`} onClick={() => onChange(selected.filter((c) => c !== code))}>
                <X size={12} />
              </button>
            </span>
          ))
        ) : (
          <span className="store-none">不限地区（全部 {regions.length} 个）</span>
        )}
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <MapPin />
          选择地区
        </Button>
        {mine.length > 0 && !same && (
          <Button variant="outline" size="sm" onClick={() => onChange(ordered(mine))}>
            用我的地区
          </Button>
        )}
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            不限地区
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="planner-dialog sm:max-w-[560px]">
          <DialogTitle>你能用的 App Store 地区</DialogTitle>
          <DialogDescription>只在勾选的地区里找最低价；一个都不选表示不限地区。</DialogDescription>
          {open && (
            <RegionChecklist regions={regions} selected={selected} onChange={(codes) => onChange(ordered(codes))} />
          )}
          <div className="planner-dialog-actions">
            <Button variant="ghost" size="sm" onClick={() => onChange([])} disabled={!selected.length}>
              清空
            </Button>
            <Button size="sm" onClick={() => setOpen(false)}>
              完成（{selected.length || "不限"}）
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
        placeholder="搜索地区、代码或币种…"
        aria-label="搜索地区"
      />
      <div className="planner-checklist">
        {[...AREAS, null].map((area) => {
          const items = regions.filter((r) => r.area === area && match(r));
          if (!items.length) return null;
          return (
            <fieldset key={area ?? "other"}>
              <legend>{area ? AREA_NAMES[area] : "其他"}</legend>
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
