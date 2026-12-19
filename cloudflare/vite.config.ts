import { SITE_NAME, SITE_TAGLINE, SITE_DESCRIPTION, SITE_FAVICON, SITE_LOGO } from "./shared/site.ts";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { THEME_COLORS, iconSvg, webManifest } from "./shared/web-manifest.ts";

export default defineConfig({
  root: "web",
  publicDir: "static",
  resolve: {
    alias: { "@": fileURLToPath(new URL("./web", import.meta.url)) },
  },
  plugins: [
    tailwindcss(),
    react(),
    {
      name: "site-meta",
      transformIndexHtml: (html: string) =>
        html
          .replaceAll("%SITE_TITLE%", escapeHtml(`${SITE_NAME} · ${SITE_TAGLINE}`))
          .replaceAll("%SITE_DESCRIPTION%", escapeHtml(SITE_DESCRIPTION))
          .replaceAll("%SITE_FAVICON%", escapeHtml(SITE_FAVICON))
          .replaceAll("%SITE_LOGO%", escapeHtml(SITE_LOGO))
          .replaceAll("%SITE_NAME%", escapeHtml(SITE_NAME))
          .replaceAll("%SITE_TAGLINE%", escapeHtml(SITE_TAGLINE))
          .replaceAll("%THEME_LIGHT%", THEME_COLORS.light)
          .replaceAll("%THEME_DARK%", THEME_COLORS.dark),
    },
    webAppManifest(),
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (proxyReq, request) => {
            // Only translate this dev server's own origin; foreign origins
            // still reach the Worker unchanged and fail its CSRF check.
            if (request.headers.origin === "http://127.0.0.1:5173") {
              proxyReq.setHeader("Origin", "http://127.0.0.1:8787");
            }
          });
        },
      },
    },
  },
  build: {
    outDir: "../public",
    emptyOutDir: true,
    cssMinify: true,
    // Hashed names let /assets/* be cached forever; index.html (rendered by
    // the Worker) always points at the current build.
    rollupOptions: {
      output: {
        entryFileNames: "assets/app-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});

/**
 * /manifest.webmanifest and its PNG icons, rendered from this installation's
 * SVG favicon. Without an SVG favicon the manifest lists no PNG icons.
 */
function webAppManifest(): Plugin {
  const site = { name: SITE_NAME, tagline: SITE_TAGLINE, description: SITE_DESCRIPTION, favicon: SITE_FAVICON };
  const faviconFile = fileURLToPath(new URL(`./web/static${SITE_FAVICON}`, import.meta.url));
  const svg = SITE_FAVICON.endsWith(".svg") && existsSync(faviconFile) ? readFileSync(faviconFile, "utf8") : null;
  const manifest = () => JSON.stringify(webManifest(site, undefined, svg !== null), null, 2);
  return {
    name: "web-app-manifest",
    configureServer(server) {
      server.middlewares.use("/manifest.webmanifest", (_req, res) => {
        res.setHeader("Content-Type", "application/manifest+json");
        res.end(manifest());
      });
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: manifest() });
      if (!svg) return;
      const require = createRequire(import.meta.url);
      await initWasm(readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm"))).catch((error: Error) => {
        // initWasm may only run once per process (e.g. a watch rebuild).
        if (!/already/i.test(error.message)) throw error;
      });
      for (const [fileName, size, maskable] of [
        ["icons/icon-192.png", 192, false],
        ["icons/icon-512.png", 512, false],
        ["icons/maskable-512.png", 512, true],
      ] as const) {
        const resvg = new Resvg(iconSvg(svg, maskable), {
          fitTo: { mode: "width", value: size },
          font: { loadSystemFonts: false },
        });
        try {
          this.emitFile({ type: "asset", fileName, source: resvg.render().asPng() });
        } finally {
          resvg.free();
        }
      }
    },
  };
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
