/**
 * The page's language, read once from the address: /en/... is English, every
 * other path Chinese. Switching language loads the other page in full, so the
 * language never changes while the app is running.
 */
import { formatTime, listJoin, localizeHref, splitLang, type Dict, type Lang } from "../../shared/i18n";
import { planName } from "../../shared/app-store-meta";
import { siteName } from "../../shared/site";
import type { PlanRef } from "../../shared/app-prices";

export const LANG: Lang = typeof location === "undefined" ? "zh" : splitLang(location.pathname).lang;
export const EN = LANG === "en";

/** The site's name in the page's language. */
export const SITE_NAME = siteName(LANG);

/** The text of the current language from a component's dictionary. */
export const useText = <T,>(dict: Dict<T>): T => dict[LANG];
/** A page link in the current language ("/apps/claude" → "/en/apps/claude" on English pages). */
export const pageHref = (href: string) => localizeHref(LANG, href);
/** An observation time in the page's language (UTC+8 in Chinese, UTC in English). */
export const showTime = (iso: string) => formatTime(iso, LANG);
/** A plan's name in the page's language. */
export const showPlan = (plan: PlanRef) => planName(plan, LANG);
/** A list joined the page's way: 「、」 in Chinese, commas in English. */
export const joinList = (items: string[]) => listJoin(items, LANG);
/** The separator between list items. */
export const LIST_SEP = LANG === "en" ? ", " : "、";
