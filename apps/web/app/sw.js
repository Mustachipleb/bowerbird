// Bowerbird service worker (M6 — TODO P4-1/P4-2).
//
// Built with Workbox `injectManifest` (vite.config.ts): `self.__WB_MANIFEST`
// below is replaced at build time with the precache manifest.
//
// Privacy rules (spec §2, TODO P4-1):
// - The precache holds **build artefacts only** (hashed JS/CSS, the SPA
//   shell, icons) — everything that exists in build/client.
// - There is deliberately NO runtimeCaching: /api/* responses (sessions,
//   profiles, introductions, messages, photos) are never stored by the app
//   shell and always go to the network. The navigation fallback denylists
//   /api so the shell is never served for an API navigation.
// - Push (TODO P4-2) is opt-in and the payload is neutral by construction:
//   the API sends {title, body, url} — a localized hint with no message
//   content and no names (lock screens are shared surfaces). The worker
//   renders it verbatim; nothing is derived, stored or re-sent.
//
// Plain JS on purpose: the SW world has no DOM/window, and keeping this
// file type-free avoids dragging WebWorker lib conflicts into the app's
// TS config. The eslint override in eslint.config.mjs grants the worker
// globals (self/caches/clients) for this file.

import { clientsClaim } from "workbox-core";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

// Precache the build artefacts; drop caches from outdated deploys.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA navigations fall back to the shell — but never for /api (privacy:
// an API navigation must never receive cached app content).
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//],
  }),
);

// Respectful updates (TODO P4-1): the worker waits; the UI posts
// SKIP_WAITING only when the member presses the update banner's button.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
clientsClaim();

// --- web push (M6, TODO P4-2) ------------------------------------------------

/**
 * Show the push exactly as sent. The API's payload is the neutral
 * {title, body, url} triple (push-templates.ts) — no badge counts, no
 * vibration, no re-engagement tricks, and anything that does not match the
 * shape is ignored rather than rendered.
 */
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    return; // Not our payload shape — drop it silently.
  }
  if (typeof payload?.title !== "string" || typeof payload?.body !== "string") return;
  const url = typeof payload.url === "string" && payload.url.length > 0 ? payload.url : "/";
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      data: { url },
    }),
  );
});

/**
 * A click focuses an open app window and navigates it to the push target
 * (or opens one). The URL comes from our own payload — never arbitrary
 * script.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client && client.url !== url) {
            await client.navigate(url);
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
