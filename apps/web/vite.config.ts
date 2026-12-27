import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

// The PWA service worker precaches **build artefacts only** (hashed JS/CSS,
// the SPA shell, brand icons). Privacy rules (TODO P4-1):
//   - `/api/*` is never cached — `app/sw.js` registers no runtimeCaching at
//     all, so every API/photo request goes straight to the network (Workbox
//     only answers precached URLs); the navigation route in `app/sw.js`
//     denylists /api so the shell is never served for an API navigation.
//   - No user data, message content or photo bytes can end up in a cache:
//     only files that exist in `build/client` (plus the SPA shell, added
//     explicitly — see injectManifest below) are ever precached.
// `strategies: "injectManifest"` (TODO P4-2): the SW source lives in
// `app/sw.js` (plain JS — the SW world has its own DOM-less typings) and is
// compiled into the build with the precache manifest injected. Hand-writing
// the source keeps the push handler (opt-in web push, neutral payloads) in
// our code next to the update flow, instead of inside plugin magic.
// Registration is hand-rolled (`app/lib/pwa.ts`) instead of the plugin's
// virtual module: fewer moving parts, and the update flow (prompt → user
// opts in → SKIP_WAITING) stays visible in our own code.
const CLIENT_BUILD_DIR = new URL("./build/client", import.meta.url).pathname;

// Per-build revision for the precached SPA shell (see the injectManifest
// block below): any value that changes per deploy works — workbox only
// re-fetches the shell when its revision differs from the cached one.
const BUILD_REVISION = new Date().toISOString();

export default defineConfig({
  plugins: [
    tailwindcss(),
    reactRouter(),
    VitePWA({
      // The app registers /sw.js itself (app/lib/pwa.ts); no injected script.
      injectRegister: false,
      // Hand-written SW source (app/sw.js) compiled at build time —
      // required for the push handler (injectManifest mode).
      strategies: "injectManifest",
      srcDir: "app",
      filename: "sw.js",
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
        theme_color: "#9c4221", // terracotta primary — the brand (design.md §3.1)
        background_color: "#faf5ee", // warm paper — the page background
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
      injectManifest: {
        // React Router writes the client build to build/client (its own
        // outDir convention); glob exactly that directory. Build artefacts
        // only — the SW registers no runtimeCaching, so /api and
        // /api/photos/* are always network-only. NOTE: in injectManifest
        // mode these glob options live under `injectManifest` (the
        // `workbox` section belongs to generateSW) — workbox's default
        // pattern set has no woff2, so fonts would silently drop out of
        // the precache if left there.
        globDirectory: CLIENT_BUILD_DIR,
        globPatterns: ["**/*.{js,css,html,png,svg,ico,woff2}"],
        // The SPA shell. React Router writes index.html only AFTER every
        // plugin's closeBundle has run (its `buildApp` prerender hook), so
        // the build-dir glob above cannot see it — and the navigation
        // fallback (createHandlerBoundToURL in app/sw.js) throws for URLs
        // that are not in the precache manifest. Add it explicitly: the
        // per-build revision makes workbox re-fetch the shell whenever a
        // deploy changes it (new revision = fresh cache entry; the old one
        // is deleted on activate).
        additionalManifestEntries: [{ url: "/index.html", revision: BUILD_REVISION }],
        // Classic-script output: the app registers /sw.js without
        // `type: "module"` (app/lib/pwa.ts) — every browser that can run
        // this app supports classic service workers.
        rollupFormat: "iife",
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
