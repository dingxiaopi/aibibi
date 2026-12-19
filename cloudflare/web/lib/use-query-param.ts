import * as React from "react";

/** One known value of a query string; anything malformed or unknown is the fallback. */
export function readParam(search: string, name: string, fallback: string, allowed?: readonly string[]) {
  const value = new URLSearchParams(search).get(name);
  if (!value || !/^[a-z0-9-]{1,40}$/.test(value)) return fallback;
  return allowed && !allowed.includes(value) ? fallback : value;
}

/** The query string with one value changed; the fallback is left out and other parameters stay. */
export function writeParam(search: string, name: string, value: string, fallback: string) {
  const params = new URLSearchParams(search);
  if (value === fallback) params.delete(name);
  else params.set(name, value);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * A page option kept in the address, so a link or reload shows the same view.
 * Changing it replaces the current history entry, like the savings planner.
 */
export function useQueryParam<T extends string>(name: string, fallback: T, allowed?: readonly T[]) {
  const read = () => readParam(location.search, name, fallback, allowed) as T;
  const [value, setValue] = React.useState<T>(read);
  React.useEffect(() => {
    const onPop = () => setValue(read());
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [name, fallback]);
  const update = (next: T) => {
    setValue(next);
    history.replaceState(history.state, "", location.pathname + writeParam(location.search, name, next, fallback));
  };
  return [value, update] as const;
}
