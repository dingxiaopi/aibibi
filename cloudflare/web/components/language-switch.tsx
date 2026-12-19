import { Languages } from "lucide-react";
import { localePath, type Dict } from "../../shared/i18n";
import { LANG, useText } from "../lib/i18n";

const TEXT: Dict<{ label: string; short: string; title: string }> = {
  zh: { label: "English", short: "EN", title: "Read this page in English" },
  en: { label: "中文", short: "中文", title: "阅读本页中文版" },
};

/** The other language's address of the current page, query string included. */
export function switchHref(path: string, search: string) {
  return localePath(LANG === "en" ? "zh" : "en", path) + search;
}

/**
 * Link to the same page in the other language. A full page load, so the server
 * renders the other language's text, metadata and data. `path` has no language prefix.
 */
export function LanguageSwitch({ path, compact = false }: { path: string; compact?: boolean }) {
  const t = useText(TEXT);
  const other = LANG === "en" ? "zh-CN" : "en";
  return (
    <a
      className="site-language"
      href={switchHref(path, typeof location === "undefined" ? "" : location.search)}
      hrefLang={other}
      lang={other}
      title={t.title}
      aria-label={compact ? t.label : undefined}
      data-compact={compact || undefined}
      // The planner rewrites its query in place; read it when the link is followed.
      onClick={(event) => void (event.currentTarget.href = switchHref(path, location.search))}
    >
      <Languages size={compact ? 16 : 17} aria-hidden="true" />
      <span>{compact ? t.short : t.label}</span>
    </a>
  );
}
