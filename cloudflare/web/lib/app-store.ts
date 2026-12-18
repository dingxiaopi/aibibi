import * as React from "react";
import type {
  AppDetailResponse,
  AppsResponse,
  ExcludedReason,
  RegionDetailResponse,
  RegionsResponse,
} from "../../shared/app-prices";
import type { PageMeta } from "../../shared/app-store-meta";
import type { PriceHistoryResponse } from "../../shared/price-history";
import { useApi } from "./use-api";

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

export const REASON_NAMES: Record<ExcludedReason, string> = {
  unavailable: "App Store 未上架",
  missing: "页面没有这个套餐",
  review: "多个价格待核对",
  stale: "价格过期或最近采集失败",
  failed: "最近采集失败",
  unchecked: "尚未采集",
};

export type Currency = "CNY" | "USD";
const CURRENCY_KEY = "bijia-currency";
const currencyListeners = new Set<() => void>();
function readCurrency(): Currency {
  try {
    return localStorage.getItem(CURRENCY_KEY) === "USD" ? "USD" : "CNY";
  } catch {
    return "CNY";
  }
}
/** Converted-amount currency, remembered in this browser and shared by every page. */
export function useCurrency() {
  const currency = React.useSyncExternalStore(
    (listener) => {
      currencyListeners.add(listener);
      return () => currencyListeners.delete(listener);
    },
    readCurrency,
    () => "CNY" as Currency,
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
  }, [meta?.title, meta?.description]);
}
