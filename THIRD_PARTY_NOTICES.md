# Third-party materials

The aibibi source code is distributed under the MIT license in `LICENSE`. Existing third-party notices remain in place.

- React, Vite, Tailwind CSS, Radix, Lucide and other dependencies retain their
  respective licenses; see the installed packages and `cloudflare/package-lock.json`.
- UI component attribution: `cloudflare/web/components/ui/LICENSE.shadcn`.
- Brand icon assets: `cloudflare/web/static/brands/LICENSE` and the adjacent
  `SOURCES.md` attribution file.
- The Bibi Wordmark font is derived from Glow Sans, licensed under SIL OFL 1.1.
  Its OFL notice and provenance are in `cloudflare/web/static/fonts/`.
  The font contains only the original brand's small character subset; custom
  site names use the system font for characters outside that subset.
- Share images (OG) are drawn by the Worker with subsets of Noto Sans
  (© 2022 The Noto Project Authors) and Noto Sans SC from Noto Sans CJK 2.004
  (© 2014-2021 Adobe), both licensed under SIL OFL 1.1. The subsets, their OFL
  texts (`OFL-NotoSans.txt`, `OFL-NotoSansCJK.txt`) and provenance are in
  `cloudflare/web/static/fonts/og/`; `cloudflare/scripts/og-fonts.mjs` rebuilds
  them from the pinned upstream files. Glyphs are kept unmodified.
- The share-image renderer bundles satori (MPL-2.0, with yoga-layout, MIT) and
  @resvg/resvg-wasm (MPL-2.0), used unmodified from npm; their source is
  available from the packages listed in `cloudflare/package-lock.json`.

Product and company names identify the products being compared. They do not
imply affiliation or endorsement. See `DATA_POLICY.md` and `TRADEMARKS.md`.
