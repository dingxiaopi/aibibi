/**
 * Web app manifest, built from the site configuration at build time
 * (vite.config.ts writes it to /manifest.webmanifest), so every installation
 * gets its own name and icons.
 *
 * There is deliberately no service worker: prices must always come from the
 * network with their observation times, under the Worker's own cache rules.
 * See public-docs/architecture.md ("Installable app").
 */

/** Page background (`--paper` in web/styles.css) per theme; also the browser theme colour. */
export const THEME_COLORS = { light: "#f7f8fa", dark: "#101216" } as const;

/** PNG icons rendered from the site favicon; the 512px maskable one has a safe-zone margin. */
export const MANIFEST_ICONS = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;

export type ManifestSite = {
  name: string;
  tagline: string;
  description: string;
  /** Path of the SVG favicon, e.g. /brand/favicon.svg. */
  favicon: string;
};

export type ManifestText = {
  lang: string;
  shortcuts: { name: string; url: string }[];
};

export const MANIFEST_TEXT_ZH: ManifestText = {
  lang: "zh-CN",
  shortcuts: [
    { name: "省钱计算器", url: "/planner" },
    { name: "同档对比", url: "/tiers" },
    { name: "价格动态", url: "/changes" },
  ],
};

export function webManifest(site: ManifestSite, text: ManifestText = MANIFEST_TEXT_ZH, pngIcons = true) {
  const svg = site.favicon.endsWith(".svg")
    ? [{ src: site.favicon, sizes: "any", type: "image/svg+xml", purpose: "any" }]
    : [];
  return {
    id: "/",
    name: site.name,
    short_name: site.name,
    description: site.description || site.tagline,
    lang: text.lang,
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // The site opens in the dark theme unless the reader picked light.
    background_color: THEME_COLORS.dark,
    theme_color: THEME_COLORS.dark,
    categories: ["utilities", "shopping"],
    icons: [...(pngIcons ? MANIFEST_ICONS : []), ...svg],
    shortcuts: text.shortcuts,
  };
}

/**
 * Square icon: the favicon on its own. Maskable: the favicon shrunk into the
 * 80% safe zone on a full-bleed background, the fill of the favicon's first
 * <rect> (its tile) when it has one, so the tile edge does not show.
 */
export function iconSvg(favicon: string, maskable: boolean) {
  const inner = favicon.replace(/^\s*<\?xml[^>]*>\s*/, "");
  if (!maskable) return inner;
  const fill = /<rect\b[^>]*\bfill="(#[0-9a-f]{3,8})"/i.exec(inner)?.[1] ?? THEME_COLORS.dark;
  // Nest the favicon as an inner <svg>; its own viewBox scales it into the safe zone.
  const nested = inner.replace(
    /<svg\b([^>]*)>/,
    (_, attrs: string) =>
      `<svg x="14" y="14" width="72" height="72"${attrs.replace(/\s(?:x|y|width|height)="[^"]*"/g, "")}>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${fill}"/>${nested}</svg>`;
}
