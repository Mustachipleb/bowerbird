import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import { useTranslation } from "react-i18next";

import type { Route } from "./+types/root";
import i18n from "~/i18n/config";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "~/i18n/locales";
import { SessionProvider } from "~/lib/session";
import { initReadingComfort } from "~/lib/reading-comfort";
import { UpdatePrompt } from "~/components/UpdatePrompt";
import { SkipLink } from "~/components/ui/SkipLink";
import { PerchedBird, Sprig, TwigDivider } from "~/components/ui/motifs";
import "./app.css";

// Reading comfort (P6-7): apply the on-device preference before the first
// render — client-only SPA, so this module scope runs in the browser.
initReadingComfort();

export const links: Route.LinksFunction = () => [
  // Web manifest (TODO P4-1). Declared here rather than relying on
  // vite-plugin-pwa's HTML injection: React Router regenerates the SPA
  // shell's index.html after Vite's transform hooks, which would drop it.
  { rel: "manifest", href: "/manifest.webmanifest" },
  // Favicon: the brand mark (character pass P6-1) — the same committed PNG
  // the manifest uses; no extra asset, no external request.
  { rel: "icon", type: "image/png", href: "/icons/icon-192.png" },
];

/**
 * HTML shell. `<html lang>` defaults to nl; the locale layout updates it
 * client-side per route (see app/routes/$lang.tsx).
 *
 * `color-scheme: light` is deliberate: dark mode is not shipped (design.md
 * §2), and the declaration keeps form controls/scrollbars on the warm
 * paper palette instead of the OS dark scheme (Dark Reader friendliness,
 * design.md §6).
 */
export function Layout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <html lang="nl">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <Meta />
        <Links />
      </head>
      <body className="bg-paper font-sans text-ink antialiased">
        <SkipLink label={t("a11y.skipToContent")} />
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <Outlet />
      {/* Quiet, opt-in "new version" banner (TODO P4-1); inert outside
          production builds with a waiting service worker. */}
      <UpdatePrompt />
    </SessionProvider>
  );
}

/**
 * The boundary renders outside the locale layout's effects, so take the
 * visitor's language straight from the URL segment (audit F3: no hardcoded
 * English error text). Framework `statusText` is English — never rendered.
 */
function boundaryLocale(): Locale {
  if (typeof window !== "undefined") {
    const segment = window.location.pathname.split("/").filter(Boolean)[0];
    if (isSupportedLocale(segment)) return segment;
  }
  return DEFAULT_LOCALE;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const lng = boundaryLocale();
  const t = (key: string): string => i18n.t(key, { lng });

  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const message = notFound ? t("notFound.title") : t("errorBoundary.title");
  const details = notFound ? t("notFound.body") : t("errorBoundary.body");

  // Dev-only diagnostics; production shows nothing but the localized copy.
  let stack: string | undefined;
  if (!notFound && import.meta.env.DEV && error instanceof Error) {
    stack = error.stack;
  }

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col justify-center gap-4 p-6">
      {/* The field-sketch vignette (character pass P6-4): a 404 gets the
          perched bird + twig divider — the same quiet exit as the
          NotFoundPage — and a generic failure a small sprig. Kind and
          intentional, never blame (HANDOFF §5B). */}
      {notFound ? (
        <PerchedBird className="h-12 w-12 text-clay" />
      ) : (
        <Sprig className="h-9 w-9 text-ink-muted" />
      )}
      <h1 className="font-serif text-h1 text-ink">{message}</h1>
      <p className="text-body text-ink-muted">{details}</p>
      {notFound ? <TwigDivider className="h-4 w-44 text-ink-muted" /> : null}
      {notFound ? (
        <Link to={`/${lng}`} className="w-fit text-clay underline underline-offset-4 hover:text-clay-hover">
          {t("notFound.home")}
        </Link>
      ) : null}
      {stack !== undefined ? (
        <pre className="w-full overflow-x-auto p-4">
          <code>{stack}</code>
        </pre>
      ) : null}
    </main>
  );
}
