import { clearQueries, invalidateQueries } from "./query-cache";
import { localize } from "../../shared/names-en";
import { LANG } from "./i18n";

const ERRORS = {
  zh: { format: "服务返回的数据格式异常，请重试。", down: "服务暂时不可用，请稍后重试。", failed: "请求失败" },
  en: {
    format: "The service returned malformed data. Please try again.",
    down: "The service is unavailable right now. Please try again later.",
    failed: "Request failed",
  },
}[LANG];
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20_000),
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(
      new Error(
        response.ok ? ERRORS.format : ERRORS.down,
      ),
      { status: response.ok ? 502 : response.status },
    );
  }
  if (!response.ok) {
    const error = new Error(
      // A 404's message names what is missing and pages match it to show "not found"; other errors are shown.
      (LANG === "zh" || response.status === 404) && typeof data === "object" && data !== null && "error" in data
        ? String(data.error)
        : ERRORS.failed,
    ) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  if (
    options.method &&
    !["GET", "HEAD"].includes(options.method.toUpperCase())
  ) {
    if (/^\/api\/admin\/(login|logout)$/.test(path)) clearQueries();
    else invalidateQueries();
    if (typeof window !== "undefined")
      window.dispatchEvent(new Event("bijia:data-changed"));
  }
  // English pages show English region names, tier names and plan labels (the API itself stays Chinese).
  return localize(data, LANG) as T;
}
