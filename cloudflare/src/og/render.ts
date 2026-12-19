/**
 * Draws a share card to PNG: satori lays it out as SVG (text as paths, from the
 * bundled font subsets), resvg rasterises it. Both run as WebAssembly; the caller
 * passes the compiled modules (Workers) or their bytes (Node tests), because a
 * Worker may not compile WebAssembly from bytes at run time.
 */
import satori, { init as initYoga, type Font } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { OG_HEIGHT, OG_WIDTH, type OgCard } from "../../shared/og-card";
import { cardTree } from "./layout";

type Wasm = WebAssembly.Module | BufferSource;

/** Font files under web/static/fonts/og/, written by scripts/og-fonts.mjs. */
export const OG_FONTS = [
  { file: "noto-sans-regular.ttf", name: "Noto Sans", weight: 400 },
  { file: "noto-sans-bold.ttf", name: "Noto Sans", weight: 700 },
  { file: "noto-sans-sc-regular.otf", name: "Noto Sans SC", weight: 400 },
  { file: "noto-sans-sc-bold.otf", name: "Noto Sans SC", weight: 700 },
] as const;
export const OG_FONT_DIR = "/fonts/og/";

export type OgAssets = {
  /** Font data in the order of OG_FONTS. */
  fonts: ArrayBuffer[];
  /** Site logo as a data: URL, or null to draw the name alone. */
  logo: string | null;
};

let ready: Promise<void> | null = null;

/** Starts both WebAssembly modules once per isolate. */
export function initRenderer(yoga: Wasm, resvg: Wasm) {
  ready ??= Promise.all([initYoga(yoga), initWasm(resvg)]).then(
    () => undefined,
    (error) => {
      ready = null;
      throw error;
    },
  );
  return ready;
}

export async function cardSvg(card: OgCard, assets: OgAssets) {
  const fonts: Font[] = OG_FONTS.map((f, i) => ({
    name: f.name,
    weight: f.weight,
    style: "normal",
    data: assets.fonts[i],
  }));
  // The tree is plain objects; satori's types expect React elements.
  return satori(cardTree(card, assets.logo) as unknown as Parameters<typeof satori>[0], {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
  });
}

export async function renderCard(card: OgCard, assets: OgAssets): Promise<Uint8Array> {
  if (!ready) throw new Error("initRenderer must run first");
  await ready;
  const svg = await cardSvg(card, assets);
  const resvg = new Resvg(svg, { fitTo: { mode: "original" }, font: { loadSystemFonts: false } });
  try {
    const image = resvg.render();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}
