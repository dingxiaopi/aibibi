/** Server-rendered savings planner: crawler text and first paint for /planner, state from the query. */
import type { Snapshot } from "../../shared/app-prices";
import { PERIOD_LABELS, dollars, exclTax, planName, tierLabel, yuan } from "../../shared/app-store-meta";
import { formatTime, listJoin, type Dict, type Lang } from "../../shared/i18n";
import { TIERS, tierResponse } from "../../shared/plan-tiers";
import {
  PLANNER_PATH,
  REASON_SHORT_I18N,
  parsePlannerQuery,
  plannerMeta,
  plannerResult,
  statusText,
} from "../../shared/planner";
import { TIERS_EN } from "../../shared/names-en";
import { escapeHtml } from "./content";
import { breadcrumbLd } from "./structured-data";

const time = (iso: string, lang: Lang) => `<time datetime="${escapeHtml(iso)}">${escapeHtml(formatTime(iso, lang))}</time>`;
type Money = { cny: number; usd: number };

const zh = {
  both: (v: Money) => `${yuan(v.cny)}（${dollars(v.usd)}）`,
  notCounted: "，不计入合计",
  noUs: "美区暂无可比价格",
  source: "App Store 页面",
  summary: (counted: number, period: string, total: string, year: string) =>
    `${counted} 款 App 按各自最便宜的地区购买，${period}合计约 ${total}，一年约 ${year}。`,
  compared: (compared: number, usYear: string, saving: string, pct: string) =>
    `其中 ${compared} 款在美区也有可比价格，同样的组合在美区一年约 ${usYear}（标价不含税），一年${saving}${pct}。`,
  save: (v: string) => `可省约 ${v}`,
  more: (v: string) => `多花约 ${v}`,
  pct: (v: number) => `（${v}%）`,
  noUsAll: "所选 App 在美区都没有可比价格，无法计算节省。",
  nothing: "<p>当前选择没有可以计入的价格。</p>",
  title: "AI 订阅省钱计算器",
  intro: "<p>选档位、要用的几款 App、你能用的 App Store 地区和计费方式，算出每款 App 最便宜的地区、合计费用，以及和美区相比一年能省多少。</p>",
  current: (tier: string, period: string, regions: string, others: string) =>
    `<p>当前选择：${tier} · ${period} · ${regions}。其他档位：${others}。</p>`,
  regionsOnly: (names: string) => `地区限 ${names}`,
  anyRegion: "不限地区",
  caption: (tier: string, period: string) => `${tier}${period}：每款 App 最便宜的地区`,
  head: "<th>App / 套餐</th><th>最便宜地区</th><th>标价</th><th>折合人民币（美元）</th><th>美区标价</th><th>一年比美区省</th><th>观察时间与来源</th>",
  noApps: "<p>还没有选择 App。</p>",
  skipped: "所选地区中不参与计算的价格",
  colon: "：",
  foot: (days: number, source: string, updated: string, at: string) =>
    `<p>只用本站采集的 App Store 公开标价：未上架、缺价、待核对、采集失败或超过 ${days} 天的价格不参与计算，也不推算。月付按同一价格 × 12 计一年，年付不由月付推算。折算使用 ${source} 汇率（${updated}），仅作比较；美国、加拿大标价不含税。最近采集：${at}。<a href="/about">数据说明</a></p>`,
};
const en: typeof zh = {
  both: (v: Money) => `${dollars(v.usd)} (${yuan(v.cny)})`,
  notCounted: "; not counted in the total",
  noUs: "No comparable US price",
  source: "App Store page",
  summary: (counted: number, period: string, total: string, year: string) =>
    `Buying ${counted} ${counted === 1 ? "app" : "apps"} in each one's cheapest region costs about ${total} ${period === "yearly" ? "a year" : "a month"} in total, about ${year} a year.`,
  compared: (compared: number, usYear: string, saving: string, pct: string) =>
    ` ${compared} of them also have a comparable US price; the same set costs about ${usYear} a year in the US (excl. tax), so you ${saving} a year${pct}.`,
  save: (v: string) => `save about ${v}`,
  more: (v: string) => `pay about ${v} more`,
  pct: (v: number) => ` (${v}%)`,
  noUsAll: " None of the chosen apps has a comparable US price, so no saving can be calculated.",
  nothing: "<p>Nothing in the current choice can be counted.</p>",
  title: "AI subscription savings planner",
  intro: "<p>Pick a tier, the apps you use, the App Store regions you can buy in and the billing period: see each app's cheapest region, the total, and how much a year you save against the US.</p>",
  current: (tier: string, period: string, regions: string, others: string) =>
    `<p>Current choice: ${tier} · ${period} · ${regions}. Other tiers: ${others}.</p>`,
  regionsOnly: (names: string) => `regions: ${names}`,
  anyRegion: "any region",
  caption: (tier: string, period: string) => `${tier}, ${period}: each app's cheapest region`,
  head: "<th>App / plan</th><th>Cheapest region</th><th>List price</th><th>In USD (CNY)</th><th>US list price</th><th>Saved a year vs US</th><th>Observed and source</th>",
  noApps: "<p>No app chosen yet.</p>",
  skipped: "Prices in your regions left out of the calculation",
  colon: ": ",
  foot: (days: number, source: string, updated: string, at: string) =>
    `<p>Only App Store list prices collected by this site are used: prices that are not offered, missing, need review, failed or are older than ${days} days are left out and never estimated. A monthly plan counts 12 × its price for a year; yearly prices are never derived from monthly ones. Conversions use ${source} exchange rates (${updated}), for comparison only; US and Canadian list prices exclude tax. Last collected: ${at}. <a href="/about">About the data</a></p>`,
};
const TEXT: Dict<typeof zh> = { zh, en };

export function plannerPage(data: Snapshot, search: URLSearchParams, now: number, origin: string, lang: Lang = "zh") {
  const t = TEXT[lang];
  const state = parsePlannerQuery(search);
  const res = tierResponse(data, state.tier, now)!;
  const result = plannerResult(res, state);
  const { totals, lines } = result;
  const period = PERIOD_LABELS[lang][state.period];
  const tierName = lang === "en" ? (TIERS_EN[res.tier.id]?.name ?? res.tier.name) : res.tier.name;
  const regionNames = result.regions.map((c) => res.regions.find((r) => r.code === c)!.name);
  const rows = lines
    .map((l) => {
      const name = `<th scope="row"><a href="/apps/${l.app.id}">${escapeHtml(l.app.name)}</a>${l.plan ? `<br><a href="/apps/${l.app.id}/${l.plan.id}">${escapeHtml(planName(l.plan, lang))}</a>` : ""}</th>`;
      if (!l.best || !l.plan)
        return `<tr>${name}<td colspan="6">${escapeHtml(statusText(l, tierName, state.period, result.regions.length, lang))}${t.notCounted}</td></tr>`;
      const b = l.best;
      return `<tr>${name}<td><a href="/regions/${b.code}">${escapeHtml(b.name)}</a></td><td>${escapeHtml(b.display_price)}${b.tax ? exclTax(lang) : ""}</td><td>${t.both(b)}</td><td>${
        l.us ? `${escapeHtml(l.us.display_price)}${l.us.tax ? exclTax(lang) : ""}` : t.noUs
      }</td><td>${l.saving ? (lang === "en" ? dollars(l.saving.usd) : yuan(l.saving.cny)) : "—"}</td><td>${time(b.observed_at, lang)}<br><a href="${escapeHtml(b.source_url)}" rel="noreferrer">${t.source}</a></td></tr>`;
    })
    .join("");
  const skipped = lines
    .filter((l) => l.skipped.length)
    .map(
      (l) =>
        `<li>${escapeHtml(l.app.name)}${t.colon}${listJoin(
          l.skipped.map((e) => `${escapeHtml(e.name)}${lang === "en" ? ` (${REASON_SHORT_I18N.en[e.reason]})` : REASON_SHORT_I18N.zh[e.reason]}`),
          lang,
        )}</li>`,
    )
    .join("");
  const summary = totals.counted
    ? `<p>${t.summary(totals.counted, period, t.both(totals.period), t.both(totals.year))}${
        totals.compared
          ? t.compared(
              totals.compared,
              t.both(totals.us_year),
              totals.saving_year.cny >= 0
                ? t.save(t.both(totals.saving_year))
                : t.more(t.both({ cny: -totals.saving_year.cny, usd: -totals.saving_year.usd })),
              totals.saving_pct !== null ? t.pct(totals.saving_pct) : "",
            )
          : t.noUsAll
      }</p>`
    : t.nothing;
  const meta = plannerMeta(result, tierName, lang);
  const tier = tierLabel(res.tier, lang);
  return {
    ...meta,
    content: `<h1>${t.title}</h1>${t.intro}${t.current(
      escapeHtml(tier),
      period,
      regionNames.length ? t.regionsOnly(escapeHtml(listJoin(regionNames, lang))) : t.anyRegion,
      TIERS.map((x) => `<a href="${PLANNER_PATH}?tier=${x.id}">${escapeHtml(tierLabel(x, lang))}</a>`).join(" · "),
    )}${summary}${
      rows
        ? `<table><caption>${escapeHtml(t.caption(tier, period))}</caption><thead><tr>${t.head}</tr></thead><tbody>${rows}</tbody></table>`
        : t.noApps
    }${skipped ? `<h2>${t.skipped}</h2><ul>${skipped}</ul>` : ""}${t.foot(res.stale_days, escapeHtml(res.fx.source), escapeHtml(res.fx.updated_at), time(res.collected_at, lang))}`,
    initial: { [`/api/tiers/${state.tier}`]: res } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.title, path: PLANNER_PATH }], lang)],
  };
}
