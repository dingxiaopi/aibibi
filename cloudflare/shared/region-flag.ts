/**
 * Emoji flag for an App Store region code (ISO 3166-1 alpha-2, as registered in
 * config/app-store.json). Built from regional indicator symbols, so it needs no
 * image assets; anything that is not two ASCII letters gets no flag.
 */
export function regionFlag(code: string): string {
  if (!/^[a-z]{2}$/i.test(code)) return "";
  const base = 0x1f1e6 - "A".charCodeAt(0);
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => base + c.charCodeAt(0)));
}
