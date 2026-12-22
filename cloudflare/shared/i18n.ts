/**
 * Site languages. Chinese is the default and keeps the bare URLs; English pages
 * live under /en/ with the same data. Pure functions shared by the Worker, the
 * browser and tests.
 *
 * UI text is kept in small dictionaries (`Dict<T>`: one object per language with
 * the same keys, checked by TypeScript) next to the component that uses them.
 * English names of regions, tiers and plans are in shared/names-en.ts.
 */
export type Lang = "zh" | "en";
export const LANGS: readonly Lang[] = ["zh", "en"];
export const DEFAULT_LANG: Lang = "zh";
/** BCP 47 tags for `<html lang>`, `hreflang`, JSON-LD and RSS. */
export const HTML_LANG: Record<Lang, string> = { zh: "zh-CN", en: "en" };
export const EN_PREFIX = "/en";

/** Text in every language; TypeScript checks that both have the same keys. */
export type Dict<T> = Record<Lang, T>;

/** The language of a path and the path without its language prefix ("/en" and "/en/" are the English home). */
export function splitLang(path: string): { lang: Lang; path: string } {
  if (path === EN_PREFIX || path.startsWith(`${EN_PREFIX}/`))
    return { lang: "en", path: path.slice(EN_PREFIX.length) || "/" };
  return { lang: "zh", path };
}

/** The address of a page in one language. */
export const localePath = (lang: Lang, path: string) =>
  lang === "en" ? (path === "/" ? `${EN_PREFIX}/` : `${EN_PREFIX}${path}`) : path;

const SEGMENT = "[a-z0-9-]{1,40}";
/** Every server-rendered page path (without a language prefix). */
export const PAGE_PATH = new RegExp(
  `^/(?:|about|changes|data-health|developers|guide|planner|map(?:/${SEGMENT}(?:/${SEGMENT})?)?|tiers/${SEGMENT}|apps/${SEGMENT}(?:/${SEGMENT})?|regions(?:/${SEGMENT})?)$`,
);
/** Paths that exist in both languages: the pages, the tier redirect and the feed. */
const LOCALIZED = new RegExp(`${PAGE_PATH.source}|^/tiers$|^/feed\\.xml$`);

/**
 * A root-relative link in the given language. Only pages (and the feed) have an
 * English version; API, CSV, embeds, images and other files keep their address.
 */
export function localizeHref(lang: Lang, href: string) {
  if (lang === DEFAULT_LANG || !href.startsWith("/") || href.startsWith("//")) return href;
  const [, path, rest] = /^([^?#]*)(.*)$/.exec(href)!;
  if (splitLang(path).lang === "en" || !LOCALIZED.test(path)) return href;
  return localePath(lang, path) + rest;
}

/** Prefix the page links (`href="/..."`) of server-rendered HTML for one language. */
export const localizeLinks = (lang: Lang, html: string) =>
  lang === DEFAULT_LANG ? html : html.replace(/href="(\/[^"]*)"/g, (_, href: string) => `href="${localizeHref(lang, href.replace(/&amp;/g, "&")).replace(/&/g, "&amp;")}"`);

/** Pick the text of one language. */
export const pick = <T>(dict: Dict<T>, lang: Lang): T => dict[lang];

/** Observation times: China Standard Time on the Chinese site, UTC on the English one. */
export function formatTime(iso: string, lang: Lang) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return lang === "en" ? "time unknown" : "时间未知";
  if (lang === "en") return `${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  return `${new Date(at + 8 * 3_600_000).toISOString().slice(0, 16).replace("T", " ")} (UTC+8)`;
}

/** Joins a list the way each language does: 「、」 in Chinese, commas in English. */
export const listJoin = (items: string[], lang: Lang) => items.join(lang === "en" ? ", " : "、");
