import * as React from "react";
import type {
  AppDetailResponse,
  AppsResponse,
  RegionDetailResponse,
  RegionsResponse,
} from "../../shared/app-prices";
import { REASON_NAMES_I18N, type PageMeta } from "../../shared/app-store-meta";
import type { PriceHistoryResponse } from "../../shared/price-history";
import { useApi } from "./use-api";
import { EN, LANG } from "./i18n";
import { HTML_LANG, LANGS, localePath, splitLang } from "../../shared/i18n";

export const useApps = () => useApi<AppsResponse>("/api/apps");
export const useAppDetail = (id: string) => useApi<AppDetailResponse>(`/api/apps/${id}`);
export const usePriceHistory = (app: string, plan: string) =>
  useApi<PriceHistoryResponse>(`/api/apps/${app}/${plan}/history`);
export const useRegions = () => useApi<RegionsResponse>("/api/regions");
export const useRegionDetail = (code: string) => useApi<RegionDetailResponse>(`/api/regions/${code}`);

/** Brand icon keys in components/brand-icon.tsx. */
export const APP_BRAND: Record<string, string> = {
  chatgpt: "gpt",
  claude: "claude",
  gemini: "gemini",
  grok: "grok",
  perplexity: "perplexity",
  copilot: "copilot",
  poe: "poe",
  mistral: "mistral",
  // No locally stored brand mark yet; BrandIcon falls back to a generic icon.
  characterai: "characterai",
};
export const NAV_APPS = [
  { id: "chatgpt", name: "ChatGPT" },
  { id: "claude", name: "Claude" },
  { id: "gemini", name: "Gemini" },
  { id: "grok", name: "Grok" },
  { id: "perplexity", name: "Perplexity" },
  { id: "copilot", name: "Copilot" },
  { id: "poe", name: "Poe" },
  { id: "mistral", name: "Mistral Vibe" },
  { id: "characterai", name: "Character.AI" },
];

/** Why a region has no comparable price, in the page's language; shared with the server-rendered pages. */
export const REASON_NAMES = REASON_NAMES_I18N[LANG];

export type Currency = "CNY" | "USD";
/** CNY by default on the Chinese site and USD on the English one; each language remembers its own choice. */
const CURRENCY_KEY = EN ? "bijia-currency-en" : "bijia-currency";
const DEFAULT_CURRENCY: Currency = EN ? "USD" : "CNY";
const currencyListeners = new Set<() => void>();
function readCurrency(): Currency {
  try {
    const saved = localStorage.getItem(CURRENCY_KEY);
    return saved === "USD" || saved === "CNY" ? saved : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}
/** Converted-amount currency, remembered in this browser and shared by every page of one language. */
export function useCurrency() {
  const currency = React.useSyncExternalStore(
    (listener) => {
      currencyListeners.add(listener);
      return () => currencyListeners.delete(listener);
    },
    readCurrency,
    () => DEFAULT_CURRENCY,
  );
  const setCurrency = React.useCallback((value: Currency) => {
    try {
      localStorage.setItem(CURRENCY_KEY, value);
    } catch {}
    for (const listener of currencyListeners) listener();
  }, []);
  return [currency, setCurrency] as const;
}

/** Keep the browser title and description in step with the server-rendered ones. */
export function usePageMeta(meta: PageMeta | null) {
  React.useEffect(() => {
    if (!meta) return;
    document.title = meta.title;
    let node = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!node) {
      node = document.createElement("meta");
      node.name = "description";
      document.head.appendChild(node);
    }
    node.content = meta.description;
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = location.origin + location.pathname;
    // Language alternates follow in-app navigation; x-default is the Chinese page.
    const path = splitLang(location.pathname).path;
    for (const lang of LANGS) {
      const link = document.head.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${HTML_LANG[lang]}"]`);
      if (link) link.href = location.origin + localePath(lang, path);
    }
    const fallback = document.head.querySelector<HTMLLinkElement>('link[rel="alternate"][hreflang="x-default"]');
    if (fallback) fallback.href = location.origin + path;
  }, [meta?.title, meta?.description]);
}
