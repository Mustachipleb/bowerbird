import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import i18n from "~/i18n/config";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "~/i18n/locales";
import { SessionProvider } from "~/lib/session";
import { UpdatePrompt } from "~/components/UpdatePrompt";
import "./app.css";

export const links: Route.LinksFunction = () => [
  // Web manifest (TODO P4-1). Declared here rather than relying on
  // vite-plugin-pwa's HTML injection: React Router regenerates the SPA
  // shell's index.html after Vite's transform hooks, which would drop it.
  { rel: "manifest", href: "/manifest.webmanifest" },
];

/**
 * HTML shell. `<html lang>` defaults to nl; the locale layout updates it
 * client-side per route (see app/routes/$lang.tsx).
 */
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="bg-stone-50 text-stone-900 antialiased">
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
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">{message}</h1>
      <p className="text-lg leading-relaxed">{details}</p>
      {notFound ? (
        <Link to={`/${lng}`} className="text-emerald-800 underline underline-offset-4">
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
