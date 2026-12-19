/** Server-rendered region price map: crawler text and first paint for /map, /map/{app} and /map/{app}/{plan}. */
import { appDetail, appsResponse, type Snapshot } from "../../shared/app-prices";
import { REASON_NAMES, beijingTime, dollars, planName, selectedBoard, yuan } from "../../shared/app-store-meta";
import {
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

const time = (iso: string) => `<time datetime="${escapeHtml(iso)}">${escapeHtml(beijingTime(iso))}</time>`;

export function mapPage(
  data: Snapshot,
  appId: string | undefined,
  planId: string | undefined,
  now: number,
  origin: string,
) {
  const list = appsResponse(data, now);
  const app = mapSelection(list, appId);
  if (!app) return null;
  const detail = appDetail(data, app.id, now)!;
  const board = selectedBoard(detail, planId);
  if (!board) return null;
  const meta = appId ? mapMeta(detail, planId)! : mapIndexMeta();
  const name = planName(board.plan);
  const cells = mapCells(board);

  const apps = list.apps
    .map((a) =>
      a.id === app.id ? `<b>${escapeHtml(a.name)}</b>` : `<a href="${mapPath(a.id)}">${escapeHtml(a.name)}</a>`,
    )
    .join(" · ");
  const plans = detail.plans
    .map((b) =>
      b.plan.id === board.plan.id
        ? `<b>${escapeHtml(planName(b.plan))}</b>`
        : `<a href="${mapPath(app.id, b.plan.id)}">${escapeHtml(planName(b.plan))}</a>`,
    )
    .join(" · ");
  const bands = board.us
    ? MAP_BANDS.map((band) => {
        const rows = cells
          .flatMap((c) => (c.kind === "priced" && c.band === band.id ? [c.price] : []))
          .map((p) => {
            return `<tr><th scope="row"><a href="/regions/${p.code}">${escapeHtml(p.name)}</a></th><td>${escapeHtml(p.display_price)}${p.tax ? "（不含税）" : ""}</td><td>${yuan(p.cny)}</td><td>${dollars(p.usd)}</td><td>${escapeHtml(vsUsText(p))}</td><td>${time(p.observed_at)}</td></tr>`;
          })
          .join("");
        return rows
          ? `<h3>${escapeHtml(band.label)}</h3><table><thead><tr><th>地区</th><th>本币原价</th><th>折合人民币</th><th>折合美元</th><th>相对美区</th><th>采集时间</th></tr></thead><tbody>${rows}</tbody></table>`
          : "";
      }).join("")
    : `<p>美区暂无可比价格，地图不按相对美区着色。各地区价格见<a href="/apps/${app.id}/${board.plan.id}">${escapeHtml(name)} 价格排行</a>。</p>`;
  const unavailable = cells.flatMap((c) => (c.kind === "unavailable" ? [escapeHtml(c.excluded.name)] : []));
  const none = cells
    .flatMap((c) =>
      c.kind === "none"
        ? [`<li>${escapeHtml(c.excluded.name)}：${escapeHtml(REASON_NAMES[c.excluded.reason])}</li>`]
        : [],
    )
    .join("");
  const crumbs: Crumb[] = [{ name: "价格地图", path: MAP_PATH }];
  if (appId) crumbs.push({ name: planId ? name : detail.app.name, path: mapPath(app.id, planId) });

  return {
    ...meta,
    content: `<h1>${escapeHtml(name)} 地区价格地图</h1><p>${escapeHtml(meta.description)}</p><p>App：${apps}</p><p>套餐：${plans}</p>${
      board.us
        ? `<p>对比基准：美区 ${escapeHtml(board.us.display_price)}（约 ${yuan(board.us.cny)}），采集于 ${time(board.us.observed_at)}。</p>`
        : ""
    }<h2>各地区相对美区的价格</h2>${bands}${unavailable.length ? `<p>App Store 未上架：${unavailable.join("、")}。</p>` : ""}${
      none ? `<h2>暂无可比价格的地区</h2><ul>${none}</ul>` : ""
    }<p>人民币与美元折算使用 ${escapeHtml(detail.fx.source)} 汇率（${escapeHtml(detail.fx.updated_at)}），仅作比较；超过 ${detail.stale_days} 天未更新、缺价或待核对的价格不着色，也不猜测。<a href="/apps/${app.id}/${board.plan.id}">${escapeHtml(name)} 价格排行</a> · <a href="/about">数据说明</a></p>`,
    initial: { "/api/apps": list, [`/api/apps/${app.id}`]: detail } as Record<string, unknown>,
    missing: false,
    jsonLd: [breadcrumbLd(origin, crumbs)],
  };
}
