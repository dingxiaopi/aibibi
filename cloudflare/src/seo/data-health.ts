/** Server-rendered data health page: crawler text and first paint for /data-health. */
import type { Snapshot } from "../../shared/app-prices";
import { planName } from "../../shared/app-store-meta";
import { formatTime, listJoin, type Dict, type Lang } from "../../shared/i18n";
import {
  HEALTH_API,
  HEALTH_PATH,
  ISSUE_KINDS,
  KIND_NAMES_I18N,
  healthMeta,
  healthResponse,
  issueCount,
  type HealthCounts,
} from "../../shared/data-health";
import { escapeHtml } from "./content";
import { localize } from "../../shared/names-en";
import { breadcrumbLd } from "./structured-data";

const COLUMNS = ["ok", ...ISSUE_KINDS, "unavailable"] as const;
const time = (iso: string | null, lang: Lang) =>
  iso ? `<time datetime="${escapeHtml(iso)}">${escapeHtml(formatTime(iso, lang))}</time>` : "—";
const cells = (counts: HealthCounts) => COLUMNS.map((k) => `<td>${counts[k]}</td>`).join("");

const zh = {
  title: "数据健康",
  summary: (at: string, total: number, ok: number, unavailable: number) =>
    `<p>最近一次采集：${at}。共 ${total} 个「套餐 × 地区」，${ok} 个有可比价格，${unavailable} 个是 App Store 明确未上架。</p>`,
  appsHeading: "各 App 采集状态",
  lastCheck: "最近检查",
  expires: "排行有效至",
  regionsHeading: "有问题的地区",
  region: "地区",
  issuesHeading: "缺价、待核对与采集失败明细",
  issuesHead: "<th>情况</th><th>App</th><th>地区</th><th>套餐</th><th>原因</th><th>最近尝试</th>",
  candidates: (list: string) => `（页面价格：${list}）`,
  observed: (at: string) => `；上次价格观察于 ${at}`,
  allGood: "<p>所有登记的套餐和地区都有可比价格或明确的未上架答复。</p>",
  foot: `<p>缺价、待核对、过期和采集失败的价格都不参与排行，也不猜测；采集失败时保留上次价格和它的原观察时间，只作记录。<a href="/about">数据说明</a></p>`,
};
const en: typeof zh = {
  title: "Data health",
  summary: (at: string, total: number, ok: number, unavailable: number) =>
    `<p>Last collection: ${at}. Of ${total} plan × region slots, ${ok} have a comparable price and ${unavailable} are explicitly not offered in the App Store.</p>`,
  appsHeading: "Collection status by app",
  lastCheck: "Last check",
  expires: "Ranked until",
  regionsHeading: "Regions with issues",
  region: "Region",
  issuesHeading: "Missing, unverified and failed prices in detail",
  issuesHead: "<th>Status</th><th>App</th><th>Region</th><th>Plans</th><th>Reason</th><th>Last attempt</th>",
  candidates: (list: string) => ` (prices on the page: ${list})`,
  observed: (at: string) => `; last price observed ${at}`,
  allGood: "<p>Every registered plan and region has a comparable price or a definite “not offered” answer.</p>",
  foot: `<p>Missing, unverified, stale and failed prices are never ranked or guessed. When collection fails, the last price is kept with its original observation time for the record only. <a href="/about">About the data</a></p>`,
};
const TEXT: Dict<typeof zh> = { zh, en };

/**
 * `data` is the snapshot as served (`localize`d for English). Issues are ordered by
 * the Chinese region names, as the API returns them, so the English page builds the
 * response from the original snapshot and then translates it, exactly as the browser does.
 */
export function healthPage(data: Snapshot, now: number, origin: string, lang: Lang = "zh", original: Snapshot = data) {
  const t = TEXT[lang];
  const kinds = KIND_NAMES_I18N[lang];
  const head = COLUMNS.map((k) => `<th>${kinds[k]}</th>`).join("");
  const res = localize(healthResponse(original, now), lang);
  const meta = healthMeta(res, lang);
  const apps = res.apps
    .map(
      (a) =>
        `<tr><th scope="row"><a href="/apps/${a.app.id}">${escapeHtml(a.app.name)}</a></th>${cells(a.counts)}<td>${time(a.checked_at, lang)}</td><td>${time(a.expires_at, lang)}</td></tr>`,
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
        `<tr><td>${kinds[i.kind]}</td><th scope="row"><a href="/apps/${i.app.id}">${escapeHtml(i.app.name)}</a></th><td><a href="/regions/${i.region.code}">${escapeHtml(i.region.name)}</a></td><td>${listJoin(i.plans.map((p) => escapeHtml(planName(p, lang))), lang)}</td><td>${escapeHtml(i.reason)}${i.candidates.length ? escapeHtml(t.candidates(i.candidates.join(" / "))) : ""}${i.observed_at ? t.observed(time(i.observed_at, lang)) : ""}</td><td>${time(i.attempted_at, lang)}</td></tr>`,
    )
    .join("");
  return {
    ...meta,
    content: `<h1>${t.title}</h1><p>${escapeHtml(meta.description)}</p>${t.summary(time(res.collected_at, lang), res.total, res.counts.ok, res.counts.unavailable)}<h2>${t.appsHeading}</h2><table><thead><tr><th>App</th>${head}<th>${t.lastCheck}</th><th>${t.expires}</th></tr></thead><tbody>${apps}</tbody></table>${
      regions ? `<h2>${t.regionsHeading}</h2><table><thead><tr><th>${t.region}</th>${head}</tr></thead><tbody>${regions}</tbody></table>` : ""
    }<h2>${t.issuesHeading}</h2>${
      issues ? `<table><thead><tr>${t.issuesHead}</tr></thead><tbody>${issues}</tbody></table>` : t.allGood
    }${t.foot}`,
    initial: { [HEALTH_API]: res } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.title, path: HEALTH_PATH }], lang)],
  };
}
