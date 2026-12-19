/**
 * Regenerates the small font subsets the Worker draws share images (OG) with.
 *
 *   npm run og:fonts
 *
 * Downloads the pinned Noto Sans and Noto Sans SC releases once (checked by
 * SHA-256, kept in node_modules/.cache), keeps only the characters the cards can
 * show and writes the subsets to web/static/fonts/og/ together with the list of
 * covered characters (shared/og-glyphs.json). Run it after adding a region, app,
 * plan or tier whose name uses a new Chinese character; tests/og-card.test.ts
 * fails until then. Development only: CI and the Worker never download fonts.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Blob, Face } from "harfbuzzjs";
import subsetFont from "subset-font";
import { fromRoot } from "./lib/instance.mjs";

const NOTO_SANS = "https://github.com/notofonts/notofonts.github.io/raw/28b15b4b43b7bed62b5cf6e6b0b5ff5846270535/fonts/NotoSans/unhinted/ttf";
const NOTO_SANS_SC = "https://github.com/notofonts/noto-cjk/raw/Sans2.004/Sans/SubsetOTF/SC";

/** Latin, punctuation and currency symbols come from Noto Sans; Chinese from Noto Sans SC. */
const FONTS = [
  { out: "noto-sans-regular.ttf", url: `${NOTO_SANS}/NotoSans-Regular.ttf`, sha256: "f3961a9cde016d41a4879aecda1474d3a36d6bf54fa0e4643de029cc2248b0e8", set: "latin" },
  { out: "noto-sans-bold.ttf", url: `${NOTO_SANS}/NotoSans-Bold.ttf`, sha256: "87cb2d84472a7d66da659ee47b6cdb9552326e8c128245231f191b6ac72529d9", set: "latin" },
  { out: "noto-sans-sc-regular.otf", url: `${NOTO_SANS_SC}/NotoSansSC-Regular.otf`, sha256: "faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9", set: "cjk" },
  { out: "noto-sans-sc-bold.otf", url: `${NOTO_SANS_SC}/NotoSansSC-Bold.otf`, sha256: "c6cb5a93abaa9edc8ee7463b7ebb7f42d618d40e6ed2f7a5371c97b0b64767c0", set: "cjk" },
];

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join("");
// ASCII, Latin-1, Latin Extended-A, general punctuation, currency symbols, arrows.
const LATIN = range(0x20, 0x7e) + range(0xa0, 0x17f) + range(0x2000, 0x206f) + range(0x20a0, 0x20c0) + "←↑→↓";

/** Every character that a card can show outside of prices: registry names and the card text itself. */
function cardText() {
  const files = [
    "config/app-store.json",
    "config/plan-tiers.json",
    "config/site.json",
    "cloudflare/shared/og-card.ts",
    "cloudflare/src/og/layout.ts",
  ];
  // An installation's private site name, when present, so its own cards can show it.
  if (existsSync(fromRoot("cloudflare/.local/site.json"))) files.push("cloudflare/.local/site.json");
  return files.map((file) => readFileSync(fromRoot(file), "utf8")).join("") + "￥￦，。：；（）";
}

async function source(font) {
  const dir = fromRoot("cloudflare/node_modules/.cache/og-fonts");
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/${font.url.split("/").pop()}`;
  if (!existsSync(file)) {
    const response = await fetch(font.url);
    if (!response.ok) throw new Error(`${font.url}: HTTP ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const data = readFileSync(file);
  const sha256 = createHash("sha256").update(data).digest("hex");
  if (sha256 !== font.sha256) throw new Error(`${file}: SHA-256 ${sha256}, expected ${font.sha256}`);
  return data;
}

const unicodes = (data) => new Set(new Face(new Blob(data), 0).collectUnicodes());

const extra = [...new Set(cardText())].filter((c) => c.codePointAt(0) > 0x7e && !LATIN.includes(c)).join("");
const covered = new Set();
const outDir = fromRoot("cloudflare/web/static/fonts/og");
mkdirSync(outDir, { recursive: true });
for (const font of FONTS) {
  const data = await source(font);
  const subset = await subsetFont(data, font.set === "latin" ? LATIN : extra + LATIN.slice(0, 95), {
    targetFormat: "sfnt",
  });
  writeFileSync(`${outDir}/${font.out}`, subset);
  for (const code of unicodes(subset)) covered.add(code);
  console.log(`${font.out}: ${(subset.length / 1024).toFixed(1)} KiB`);
}
const chars = [...covered].filter((c) => c >= 0x20).sort((a, b) => a - b).map((c) => String.fromCodePoint(c)).join("");
writeFileSync(fromRoot("cloudflare/shared/og-glyphs.json"), JSON.stringify({ chars }) + "\n");
console.log(`${covered.size} characters covered`);
