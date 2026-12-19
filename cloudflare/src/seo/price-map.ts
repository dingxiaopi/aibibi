/** Server-rendered region price map: crawler text and first paint for /map, /map/{app} and /map/{app}/{plan}. */
import { appDetail, appsResponse, type Snapshot } from "../../shared/app-prices";
import { REASON_NAMES_I18N, approx, dollars, exclTax, planName, selectedBoard, yuan } from "../../shared/app-store-meta";
import { formatTime, listJoin, type Dict, type Lang } from "../../shared/i18n";
import {
  BAND_LABELS,
  MAP_BANDS,
  MAP_PATH,
  mapCells,
  mapIndexMeta,
  mapMeta,
  mapPath,
  mapSelection,
  vsUsText,
} from "../../shared/price-map";
import { escapeHtml } from "./content";
import { breadcrumbLd, type Crumb } from "./structured-data";

const time = (iso: string, lang: Lang) => `<time datetime="${escapeHtml(iso)}">${escapeHtml(formatTime(iso, lang))}</time>`;

const zh = {
  head: "<th>地区</th><th>本币原价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th><th>采集时间</th>",
  noUs: (link: string) => `<p>美区暂无可比价格，地图不按相对美区着色。各地区价格见${link}。</p>`,
  ranking: (plan: string) => `${plan} 价格排行`,
  crumb: "价格地图",
  title: (plan: string) => `${plan} 地区价格地图`,
  apps: "App：",
  plans: "套餐：",
  baseline: (price: string, converted: string, at: string) => `<p>对比基准：美区 ${price}（约 ${converted}），采集于 ${at}。</p>`,
  byRegion: "各地区相对美区的价格",
  unavailable: (names: string) => `<p>App Store 未上架：${names}。</p>`,
  none: "暂无可比价格的地区",
  colon: "：",
  foot: (source: string, updated: string, days: number, ranking: string) =>
    `<p>人民币与美元折算使用 ${source} 汇率（${updated}），仅作比较；超过 ${days} 天未更新、缺价或待核对的价格不着色，也不猜测。${ranking} · <a href="/about">数据说明</a></p>`,
};
const en: typeof zh = {
  head: "<th>Region</th><th>Local list price</th><th>In USD</th><th>In CNY</th><th>vs US</th><th>Collected</th>",
  noUs: (link: string) => `<p>There is no comparable US price, so the map is not coloured against the US. See the ${link} for every region.</p>`,
  ranking: (plan: string) => `${plan} price ranking`,
  crumb: "Price map",
  title: (plan: string) => `${plan} price map by region`,
  apps: "App: ",
  plans: "Plan: ",
  baseline: (price: string, converted: string, at: string) => `<p>Baseline: US ${price} (about ${converted}), collected ${at}.</p>`,
  byRegion: "Prices against the US by region",
  unavailable: (names: string) => `<p>Not offered in the App Store: ${names}.</p>`,
  none: "Regions without a comparable price",
  colon: ": ",
  foot: (source: string, updated: string, days: number, ranking: string) =>
    `<p>USD and CNY conversions use ${source} exchange rates (${updated}), for comparison only. Prices older than ${days} days, missing or needing review are not coloured and never guessed. ${ranking} · <a href="/about">About the data</a></p>`,
};
const TEXT: Dict<typeof zh> = { zh, en };

export function mapPage(
  data: Snapshot,
  appId: string | undefined,
  planId: string | undefined,
  now: number,
  origin: string,
  lang: Lang = "zh",
) {
  const t = TEXT[lang];
  const list = appsResponse(data, now);
  const app = mapSelection(list, appId);
  if (!app) return null;
  const detail = appDetail(data, app.id, now)!;
  const board = selectedBoard(detail, planId);
  if (!board) return null;
  const meta = appId ? mapMeta(detail, planId, lang)! : mapIndexMeta(lang);
  const name = planName(board.plan, lang);
  const cells = mapCells(board);
  const ranking = `<a href="/apps/${app.id}/${board.plan.id}">${escapeHtml(t.ranking(name))}</a>`;

  const apps = list.apps
    .map((a) =>
      a.id === app.id ? `<b>${escapeHtml(a.name)}</b>` : `<a href="${mapPath(a.id)}">${escapeHtml(a.name)}</a>`,
    )
    .join(" · ");
  const plans = detail.plans
    .map((b) =>
      b.plan.id === board.plan.id
        ? `<b>${escapeHtml(planName(b.plan, lang))}</b>`
        : `<a href="${mapPath(app.id, b.plan.id)}">${escapeHtml(planName(b.plan, lang))}</a>`,
    )
    .join(" · ");
  const converted = (p: { cny: number; usd: number }) =>
    lang === "en" ? `<td>${dollars(p.usd)}</td><td>${yuan(p.cny)}</td>` : `<td>${yuan(p.cny)}</td><td>${dollars(p.usd)}</td>`;
  const bands = board.us
    ? MAP_BANDS.map((band) => {
        const rows = cells
          .flatMap((c) => (c.kind === "priced" && c.band === band.id ? [c.price] : []))
          .map(
            (p) =>
              `<tr><th scope="row"><a href="/regions/${p.code}">${escapeHtml(p.name)}</a></th><td>${escapeHtml(p.display_price)}${p.tax ? exclTax(lang) : ""}</td>${converted(p)}<td>${escapeHtml(vsUsText(p, lang))}</td><td>${time(p.observed_at, lang)}</td></tr>`,
          )
          .join("");
        return rows
          ? `<h3>${escapeHtml(BAND_LABELS[lang][band.id])}</h3><table><thead><tr>${t.head}</tr></thead><tbody>${rows}</tbody></table>`
          : "";
      }).join("")
    : t.noUs(ranking);
  const unavailable = cells.flatMap((c) => (c.kind === "unavailable" ? [escapeHtml(c.excluded.name)] : []));
  const none = cells
    .flatMap((c) =>
      c.kind === "none"
        ? [`<li>${escapeHtml(c.excluded.name)}${t.colon}${escapeHtml(REASON_NAMES_I18N[lang][c.excluded.reason])}</li>`]
        : [],
    )
    .join("");
  const crumbs: Crumb[] = [{ name: t.crumb, path: MAP_PATH }];
  if (appId) crumbs.push({ name: planId ? name : detail.app.name, path: mapPath(app.id, planId) });

  return {
    ...meta,
    content: `<h1>${escapeHtml(t.title(name))}</h1><p>${escapeHtml(meta.description)}</p><p>${t.apps}${apps}</p><p>${t.plans}${plans}</p>${
      board.us ? t.baseline(escapeHtml(board.us.display_price), approx(board.us, lang), time(board.us.observed_at, lang)) : ""
    }<h2>${t.byRegion}</h2>${bands}${unavailable.length ? t.unavailable(listJoin(unavailable, lang)) : ""}${
      none ? `<h2>${t.none}</h2><ul>${none}</ul>` : ""
    }${t.foot(escapeHtml(detail.fx.source), escapeHtml(detail.fx.updated_at), detail.stale_days, ranking)}`,
    initial: { "/api/apps": list, [`/api/apps/${app.id}`]: detail } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, crumbs, lang)],
  };
}
