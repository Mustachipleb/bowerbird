import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

// The PWA service worker precaches **build artefacts only** (hashed JS/CSS,
// the SPA shell, brand icons). Privacy rules (TODO P4-1):
//   - `/api/*` is never cached — no runtimeCaching is configured at all, so
//     every API/photo request goes straight to the network (Workbox only
//     answers precached URLs); the navigate fallback additionally denylists
//     /api so the shell is never served for an API navigation.
//   - No user data, message content or photo bytes can end up in a cache:
//     only files that exist in `build/client` are ever precached.
// Registration is hand-rolled (`app/lib/pwa.ts`) instead of the plugin's
// virtual module: fewer moving parts, and the update flow (prompt → user
// opts in → SKIP_WAITING) stays visible in our own code.
const CLIENT_BUILD_DIR = new URL("./build/client", import.meta.url).pathname;

export default defineConfig({
  plugins: [
    tailwindcss(),
    reactRouter(),
    VitePWA({
      // The app registers /sw.js itself (app/lib/pwa.ts); no injected script.
      injectRegister: false,
      manifest: {
        name: "Bowerbird",
        short_name: "Bowerbird",
        // No `description` / `lang`: a static manifest cannot be localised,
        // and every user-facing string must exist in nl/fr/en — so the
        // manifest carries brand name + icons + colours only (documented
        // decision, architecture §0 M6). `undefined` overrides the plugin's
        // package.json auto-fill and is dropped from the emitted JSON.
        description: undefined,
        lang: undefined,
        theme_color: "#065f46", // Tailwind emerald-800 — the brand
        background_color: "#fafaf9", // Tailwind stone-50 — the page background
        display: "standalone",
        // "/" is the locale-redirect route (home.tsx → /nl): install entries
        // land on the visitor's default locale, never on a stale deep link.
        start_url: "/",
        scope: "/",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // React Router writes the client build to build/client (its own
        // outDir convention); glob exactly that directory.
        globDirectory: CLIENT_BUILD_DIR,
        // Build artefacts only. Never a runtime response: the SW has no
        // runtimeCaching, so /api and /api/photos/* are always network-only.
        globPatterns: ["**/*.{js,css,html,png,svg,ico,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: {
        // No service worker in dev (the Vite proxy owns /api; an SW would
        // only confuse HMR). PWA behaviour is verified against the build.
        enabled: false,
      },
    }),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    // React Router writes the SPA client build to build/client (its own
    // convention); vite-plugin-pwa derives the service-worker destination
    // from `build.outDir`, so pin it to the same directory (TODO P4-1).
    outDir: "build/client",
  },
  server: {
    // Dev: same-origin /api through the Vite server (the API runs on the
    // host via `pnpm dev:api`). Production gets the same shape from Caddy.
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
});
