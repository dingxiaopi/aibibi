import { useState } from "react";

/** A choice remembered in this browser. */
export function usePreference(key: string, fallback: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  });
  return [
    value,
    (next: string) => {
      if (!next) return;
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* Session only. */
      }
    },
  ] as const;
}
