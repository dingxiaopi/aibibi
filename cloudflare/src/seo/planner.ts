/** Server-rendered savings planner: crawler text and first paint for /planner, state from the query. */
import type { Snapshot } from "../../shared/app-prices";
import { beijingTime, dollars, planName, yuan } from "../../shared/app-store-meta";
import { TIERS, tierResponse } from "../../shared/plan-tiers";
import {
  PERIOD_NAMES,
  PLANNER_PATH,
  REASON_SHORT,
  parsePlannerQuery,
  plannerMeta,
  plannerResult,
  statusText,
} from "../../shared/planner";
import { escapeHtml } from "./content";
import { breadcrumbLd } from "./structured-data";

const time = (iso: string) => `<time datetime="${escapeHtml(iso)}">${escapeHtml(beijingTime(iso))}</time>`;
const both = (v: { cny: number; usd: number }) => `${yuan(v.cny)}（${dollars(v.usd)}）`;

export function plannerPage(data: Snapshot, search: URLSearchParams, now: number, origin: string) {
  const state = parsePlannerQuery(search);
  const res = tierResponse(data, state.tier, now)!;
  const result = plannerResult(res, state);
  const { totals, lines } = result;
  const period = PERIOD_NAMES[state.period];
  const regionNames = result.regions.map((c) => res.regions.find((r) => r.code === c)!.name);
  const rows = lines
    .map((l) => {
      const name = `<th scope="row"><a href="/apps/${l.app.id}">${escapeHtml(l.app.name)}</a>${l.plan ? `<br><a href="/apps/${l.app.id}/${l.plan.id}">${escapeHtml(planName(l.plan))}</a>` : ""}</th>`;
      if (!l.best || !l.plan)
        return `<tr>${name}<td colspan="6">${escapeHtml(statusText(l, res.tier.name, state.period, result.regions.length))}，不计入合计</td></tr>`;
      const b = l.best;
      return `<tr>${name}<td><a href="/regions/${b.code}">${escapeHtml(b.name)}</a></td><td>${escapeHtml(b.display_price)}${b.tax ? "（不含税）" : ""}</td><td>${both(b)}</td><td>${
        l.us ? `${escapeHtml(l.us.display_price)}${l.us.tax ? "（不含税）" : ""}` : "美区暂无可比价格"
      }</td><td>${l.saving ? yuan(l.saving.cny) : "—"}</td><td>${time(b.observed_at)}<br><a href="${escapeHtml(b.source_url)}" rel="noreferrer">App Store 页面</a></td></tr>`;
    })
    .join("");
  const skipped = lines
    .filter((l) => l.skipped.length)
    .map(
      (l) =>
        `<li>${escapeHtml(l.app.name)}：${l.skipped.map((e) => `${escapeHtml(e.name)}${REASON_SHORT[e.reason]}`).join("、")}</li>`,
    )
    .join("");
  const summary = totals.counted
    ? `<p>${totals.counted} 款 App 按各自最便宜的地区购买，${period}合计约 ${both(totals.period)}，一年约 ${both(totals.year)}。${
        totals.compared
          ? `其中 ${totals.compared} 款在美区也有可比价格，同样的组合在美区一年约 ${both(totals.us_year)}（标价不含税），一年${
              totals.saving_year.cny >= 0 ? `可省约 ${both(totals.saving_year)}` : `多花约 ${both({ cny: -totals.saving_year.cny, usd: -totals.saving_year.usd })}`
            }${totals.saving_pct !== null ? `（${totals.saving_pct}%）` : ""}。`
          : "所选 App 在美区都没有可比价格，无法计算节省。"
      }</p>`
    : "<p>当前选择没有可以计入的价格。</p>";
  const meta = plannerMeta(result, res.tier.name);
  return {
    ...meta,
    content: `<h1>AI 订阅省钱计算器</h1><p>选档位、要用的几款 App、你能用的 App Store 地区和计费方式，算出每款 App 最便宜的地区、合计费用，以及和美区相比一年能省多少。</p><p>当前选择：${escapeHtml(res.tier.name)}档 · ${period} · ${
      regionNames.length ? `地区限 ${escapeHtml(regionNames.join("、"))}` : "不限地区"
    }。其他档位：${TIERS.map((t) => `<a href="${PLANNER_PATH}?tier=${t.id}">${escapeHtml(t.name)}档</a>`).join(" · ")}。</p>${summary}${
      rows
        ? `<table><caption>${escapeHtml(res.tier.name)}档${period}：每款 App 最便宜的地区</caption><thead><tr><th>App / 套餐</th><th>最便宜地区</th><th>标价</th><th>折合人民币（美元）</th><th>美区标价</th><th>一年比美区省</th><th>观察时间与来源</th></tr></thead><tbody>${rows}</tbody></table>`
        : "<p>还没有选择 App。</p>"
    }${skipped ? `<h2>所选地区中不参与计算的价格</h2><ul>${skipped}</ul>` : ""}<p>只用本站采集的 App Store 公开标价：未上架、缺价、待核对、采集失败或超过 ${res.stale_days} 天的价格不参与计算，也不推算。月付按同一价格 × 12 计一年，年付不由月付推算。折算使用 ${escapeHtml(res.fx.source)} 汇率（${escapeHtml(res.fx.updated_at)}），仅作比较；美国、加拿大标价不含税。最近采集：${time(res.collected_at)}。<a href="/about">数据说明</a></p>`,
    initial: { [`/api/tiers/${state.tier}`]: res } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: "省钱计算器", path: PLANNER_PATH }])],
  };
}
