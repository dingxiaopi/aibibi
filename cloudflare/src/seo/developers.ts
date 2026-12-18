/** Server text of the open-data page: endpoints, fields, CSV links, embedding and terms of use. */
import { appsResponse, type Snapshot } from "../../shared/app-prices";
import { beijingTime, planName } from "../../shared/app-store-meta";
import {
  CSV_ALL,
  CSV_COLUMNS,
  DEVELOPERS_PATH,
  EMBED_DEFAULTS,
  ENDPOINTS,
  META_FIELDS,
  PRICE_FIELDS,
  USAGE_TERMS,
  csvPlanPath,
  csvRegionPath,
  developersMeta,
  embedCode,
} from "../../shared/open-data";
import { escapeHtml } from "./content";
import { breadcrumbLd } from "./structured-data";

const fields = (rows: [string, string][]) =>
  `<table><thead><tr><th>字段</th><th>含义</th></tr></thead><tbody>${rows
    .map(([name, text]) => `<tr><th scope="row"><code>${escapeHtml(name)}</code></th><td>${escapeHtml(text)}</td></tr>`)
    .join("")}</tbody></table>`;

export function developersPage(data: Snapshot, now: number, origin: string) {
  const list = appsResponse(data, now);
  const meta = developersMeta();
  const endpoints = ENDPOINTS.map((e) => `<li><code>GET ${escapeHtml(e.path)}</code>：${escapeHtml(e.summary)}</li>`).join("");
  const plans = list.apps
    .map(
      (app) =>
        `<li>${escapeHtml(app.name)}：${app.plans
          .map((p) => `<a href="${csvPlanPath(app.id, p.id)}">${escapeHtml(planName(p))}</a>`)
          .join("、")}</li>`,
    )
    .join("");
  const regions = data.regions.map((r) => `<a href="${csvRegionPath(r.code)}">${escapeHtml(r.name)}</a>`).join("、");
  const sample = list.apps[0]?.featured;
  const code = sample ? embedCode(origin, list.apps[0], sample.plan, { ...EMBED_DEFAULTS }) : "";
  return {
    ...meta,
    content: `<h1>开放数据</h1><p>${escapeHtml(meta.description)}</p><p>当前数据采集于 ${escapeHtml(beijingTime(list.collected_at))}，来源：${escapeHtml(list.source)}；汇率：${escapeHtml(list.fx.source)}（${escapeHtml(list.fx.updated_at)}）。</p>
<h2>只读 JSON 接口</h2><ul>${endpoints}</ul>${fields(META_FIELDS)}<h3>价格字段</h3>${fields(PRICE_FIELDS)}
<h2>缓存</h2><p>数据只在采集推送后变化。接口和页面在边缘节点缓存约 5 分钟，JSON 接口允许跨域读取（<code>Access-Control-Allow-Origin: *</code>）。请在自己一侧缓存结果，按 <code>collected_at</code> 判断是否有新数据。</p>
<h2>CSV 下载</h2><p><a href="${CSV_ALL}">全部当前价格</a>：每个应用、套餐和地区一行。</p><h3>按套餐</h3><ul>${plans}</ul><h3>按地区</h3><p>${regions}</p>${fields(CSV_COLUMNS)}
<h2>嵌入价格表</h2><p>把下面的代码放进网页即可显示一个套餐最便宜的地区，地址格式为 <code>/embed/{app}/{plan}</code>，可加 <code>rows</code>（1–50）、<code>currency</code>（cny 或 usd）和 <code>theme</code>（light、dark 或 auto）。</p>${code ? `<pre><code>${escapeHtml(code)}</code></pre>` : ""}
<h2>使用条款</h2><ol>${USAGE_TERMS.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol>`,
    initial: { "/api/apps": list } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: "开放数据", path: DEVELOPERS_PATH }])],
  };
}
