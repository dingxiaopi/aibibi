/** Server-rendered data health page: crawler text and first paint for /data-health. */
import type { Snapshot } from "../../shared/app-prices";
import { beijingTime, planName } from "../../shared/app-store-meta";
import {
  HEALTH_API,
  HEALTH_PATH,
  ISSUE_KINDS,
  KIND_NAMES,
  healthMeta,
  healthResponse,
  issueCount,
  type HealthCounts,
} from "../../shared/data-health";
import { escapeHtml } from "./content";
import { breadcrumbLd } from "./structured-data";

const COLUMNS = ["ok", ...ISSUE_KINDS, "unavailable"] as const;
const time = (iso: string | null) =>
  iso ? `<time datetime="${escapeHtml(iso)}">${escapeHtml(beijingTime(iso))}</time>` : "—";
const cells = (counts: HealthCounts) => COLUMNS.map((k) => `<td>${counts[k]}</td>`).join("");
const head = COLUMNS.map((k) => `<th>${KIND_NAMES[k]}</th>`).join("");

export function healthPage(data: Snapshot, now: number, origin: string) {
  const res = healthResponse(data, now);
  const meta = healthMeta(res);
  const apps = res.apps
    .map(
      (a) =>
        `<tr><th scope="row"><a href="/apps/${a.app.id}">${escapeHtml(a.app.name)}</a></th>${cells(a.counts)}<td>${time(a.checked_at)}</td></tr>`,
    )
    .join("");
  const regions = res.regions
    .filter((r) => issueCount(r.counts) > 0)
    .map(
      (r) =>
        `<tr><th scope="row"><a href="/regions/${r.code}">${escapeHtml(r.name)}</a></th>${cells(r.counts)}</tr>`,
    )
    .join("");
  const issues = res.issues
    .map(
      (i) =>
        `<tr><td>${KIND_NAMES[i.kind]}</td><th scope="row"><a href="/apps/${i.app.id}">${escapeHtml(i.app.name)}</a></th><td><a href="/regions/${i.region.code}">${escapeHtml(i.region.name)}</a></td><td>${i.plans.map((p) => escapeHtml(planName(p))).join("、")}</td><td>${escapeHtml(i.reason)}${i.candidates.length ? `（页面价格：${escapeHtml(i.candidates.join(" / "))}）` : ""}${i.observed_at ? `；上次价格观察于 ${time(i.observed_at)}` : ""}</td><td>${time(i.attempted_at)}</td></tr>`,
    )
    .join("");
  return {
    ...meta,
    content: `<h1>数据健康</h1><p>${escapeHtml(meta.description)}</p><p>最近一次采集：${time(res.collected_at)}。共 ${res.total} 个「套餐 × 地区」，${res.counts.ok} 个有可比价格，${res.counts.unavailable} 个是 App Store 明确未上架。</p><h2>各 App 采集状态</h2><table><thead><tr><th>App</th>${head}<th>最近检查</th></tr></thead><tbody>${apps}</tbody></table>${
      regions
        ? `<h2>有问题的地区</h2><table><thead><tr><th>地区</th>${head}</tr></thead><tbody>${regions}</tbody></table>`
        : ""
    }<h2>缺价、待核对与采集失败明细</h2>${
      issues
        ? `<table><thead><tr><th>情况</th><th>App</th><th>地区</th><th>套餐</th><th>原因</th><th>最近尝试</th></tr></thead><tbody>${issues}</tbody></table>`
        : "<p>所有登记的套餐和地区都有可比价格或明确的未上架答复。</p>"
    }<p>缺价、待核对、过期和采集失败的价格都不参与排行，也不猜测；采集失败时保留上次价格和它的原观察时间，只作记录。<a href="/about">数据说明</a></p>`,
    initial: { [HEALTH_API]: res } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: "数据健康", path: HEALTH_PATH }])],
  };
}
