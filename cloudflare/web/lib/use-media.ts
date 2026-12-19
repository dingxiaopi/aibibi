import * as React from "react";

/**
 * Phones: rankings switch from wide rows and tables to cards below this width.
 * Keep in sync with the `max-width: 640px` rules in pages/app-store.css.
 */
export const NARROW_QUERY = "(max-width: 640px)";

/** Whether a media query matches, updated live; false where matchMedia is unavailable (tests, SSR). */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (typeof matchMedia !== "function") return () => {};
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => typeof matchMedia === "function" && matchMedia(query).matches,
    () => false,
  );
}

export const useNarrow = () => useMediaQuery(NARROW_QUERY);
