/** The buying guide as server-rendered text; the browser page shows the same content. */
import { GUIDE, GUIDE_PATH, guideMeta, guideRows } from "../../shared/purchase-guide";
import { PAYMENT_DATES, PAYMENT_SOURCE } from "../../shared/payment-methods";
import { listJoin, type Lang } from "../../shared/i18n";
import { escapeHtml } from "./content";
import { breadcrumbLd, guideLd } from "./structured-data";

export function guidePage(origin: string, lang: Lang) {
  const t = GUIDE[lang];
  const meta = guideMeta(lang);
  const link = (label: string, url: string) => `<a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(label)}</a>`;
  const sections = t.sections
    .map(
      (s) =>
        `<h2>${escapeHtml(s.title)}</h2>${s.text.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}${s.steps ? `<ol>${s.steps.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ol>` : ""}${s.sources.length ? `<p>${s.sources.map((x) => link(x.label, x.url)).join(" · ")}</p>` : ""}`,
    )
    .join("");
  const rows = guideRows(lang)
    .map(
      (r) =>
        `<tr><th scope="row"><a href="/regions/${r.code}">${escapeHtml(r.name)}</a></th><td>${escapeHtml(r.gift_card ?? t.none)}</td><td>${escapeHtml(listJoin(r.others, lang))}</td></tr>`,
    )
    .join("");
  return {
    ...meta,
    content: `<h1>${escapeHtml(t.title)}</h1><p>${escapeHtml(t.intro)}</p>${sections}<h2>${escapeHtml(t.table)}</h2><p>${escapeHtml(`${t.note} ${t.checked}`)} ${link("support.apple.com", PAYMENT_SOURCE[lang])}</p><table><thead><tr>${t.head.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`,
    initial: {},
    missing: false,
    jsonLd: [breadcrumbLd(origin, [{ name: t.title, path: GUIDE_PATH }], lang), guideLd(origin, meta, PAYMENT_DATES.checked, lang)],
  };
}
