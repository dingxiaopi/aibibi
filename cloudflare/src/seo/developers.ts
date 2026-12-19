/** Server text of the open-data page: endpoints, fields, CSV links, embedding and terms of use. */
import { appsResponse, type Snapshot } from "../../shared/app-prices";
import { planName } from "../../shared/app-store-meta";
import { formatTime, listJoin, type Dict, type Lang } from "../../shared/i18n";
import {
  CSV_ALL,
  CSV_COLUMNS_I18N,
  DEVELOPERS_PATH,
  EMBED_DEFAULTS,
  ENDPOINTS_I18N,
  META_FIELDS_I18N,
  PRICE_FIELDS_I18N,
  USAGE_TERMS_I18N,
  csvPlanPath,
  csvRegionPath,
  developersMeta,
  embedCode,
} from "../../shared/open-data";
import { escapeHtml } from "./content";
import { breadcrumbLd } from "./structured-data";

const zh = {
  field: "字段",
  meaning: "含义",
  title: "开放数据",
  current: (at: string, source: string, fx: string, updated: string) =>
    `<p>当前数据采集于 ${at}，来源：${source}；汇率：${fx}（${updated}）。</p>`,
  api: "只读 JSON 接口",
  colon: "：",
  priceFields: "价格字段",
  cache: `<h2>缓存</h2><p>数据只在采集推送后变化。接口和页面在边缘节点缓存约 5 分钟，JSON 接口允许跨域读取（<code>Access-Control-Allow-Origin: *</code>）。请在自己一侧缓存结果，按 <code>collected_at</code> 判断是否有新数据。</p>`,
  csv: "CSV 下载",
  all: (href: string) => `<p><a href="${href}">全部当前价格</a>：每个应用、套餐和地区一行。</p>`,
  byPlan: "按套餐",
  byRegion: "按地区",
  embed: `<h2>嵌入价格表</h2><p>把下面的代码放进网页即可显示一个套餐最便宜的地区，地址格式为 <code>/embed/{app}/{plan}</code>，可加 <code>rows</code>（1–50）、<code>currency</code>（cny 或 usd）和 <code>theme</code>（light、dark 或 auto）。</p>`,
  terms: "使用条款",
};
const en: typeof zh = {
  field: "Field",
  meaning: "Meaning",
  title: "Open data",
  current: (at: string, source: string, fx: string, updated: string) =>
    `<p>Current data collected ${at}; source: ${source}; exchange rates: ${fx} (${updated}).</p>`,
  api: "Read-only JSON API",
  colon: ": ",
  priceFields: "Price fields",
  cache: `<h2>Caching</h2><p>Data changes only after a collection is pushed. Endpoints and pages are cached at the edge for about 5 minutes, and the JSON endpoints allow cross-origin reads (<code>Access-Control-Allow-Origin: *</code>). Cache results on your side and use <code>collected_at</code> to tell whether there is new data.</p>`,
  csv: "CSV downloads",
  all: (href: string) => `<p><a href="${href}">All current prices</a>: one row per app, plan and region.</p>`,
  byPlan: "By plan",
  byRegion: "By region",
  embed: `<h2>Embeddable price table</h2><p>Paste the code below into a web page to show the cheapest regions of one plan. The address is <code>/embed/{app}/{plan}</code>, with optional <code>rows</code> (1–50), <code>currency</code> (cny or usd) and <code>theme</code> (light, dark or auto). The table itself is in Chinese.</p>`,
  terms: "Terms of use",
};
const TEXT: Dict<typeof zh> = { zh, en };

export function developersPage(data: Snapshot, now: number, origin: string, lang: Lang = "zh") {
  const t = TEXT[lang];
  const fields = (rows: [string, string][]) =>
    `<table><thead><tr><th>${t.field}</th><th>${t.meaning}</th></tr></thead><tbody>${rows
      .map(([name, text]) => `<tr><th scope="row"><code>${escapeHtml(name)}</code></th><td>${escapeHtml(text)}</td></tr>`)
      .join("")}</tbody></table>`;
  const list = appsResponse(data, now);
  const meta = developersMeta(lang);
  const endpoints = ENDPOINTS_I18N[lang]
    .map((e) => `<li><code>GET ${escapeHtml(e.path)}</code>${t.colon}${escapeHtml(e.summary)}</li>`)
    .join("");
  const plans = list.apps
    .map(
      (app) =>
        `<li>${escapeHtml(app.name)}${t.colon}${listJoin(
          app.plans.map((p) => `<a href="${csvPlanPath(app.id, p.id)}">${escapeHtml(planName(p, lang))}</a>`),
          lang,
        )}</li>`,
    )
    .join("");
  const regions = listJoin(
    data.regions.map((r) => `<a href="${csvRegionPath(r.code)}">${escapeHtml(r.name)}</a>`),
    lang,
  );
  const sample = list.apps[0]?.featured;
  const code = sample ? embedCode(origin, list.apps[0], sample.plan, { ...EMBED_DEFAULTS }) : "";
  return {
    ...meta,
    content: `<h1>${t.title}</h1><p>${escapeHtml(meta.description)}</p>${t.current(escapeHtml(formatTime(list.collected_at, lang)), escapeHtml(list.source), escapeHtml(list.fx.source), escapeHtml(list.fx.updated_at))}
<h2>${t.api}</h2><ul>${endpoints}</ul>${fields(META_FIELDS_I18N[lang])}<h3>${t.priceFields}</h3>${fields(PRICE_FIELDS_I18N[lang])}
${t.cache}
<h2>${t.csv}</h2>${t.all(CSV_ALL)}<h3>${t.byPlan}</h3><ul>${plans}</ul><h3>${t.byRegion}</h3><p>${regions}</p>${fields(CSV_COLUMNS_I18N[lang])}
${t.embed}${code ? `<pre><code>${escapeHtml(code)}</code></pre>` : ""}
<h2>${t.terms}</h2><ol>${USAGE_TERMS_I18N[lang].map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ol>`,
    initial: { "/api/apps": list } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.title, path: DEVELOPERS_PATH }], lang)],
  };
}
