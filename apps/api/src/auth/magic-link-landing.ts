import type { Locale } from "@bowerbird/contracts";

/**
 * Magic-link landing page (audit P0-9): the emailed GET URL serves this
 * small, no-JavaScript confirmation page; the actual consumption happens on
 * POST. Email link scanners/prefetchers replay GETs — with the split they
 * can neither consume the token nor create an account bound to the
 * scanner's request. The trade-off (one extra click) is the price of a
 * state-changing link staying behind a GET; see architecture §4.
 *
 * Strings are inline nl/fr/en, exactly like the email templates — the API
 * owns server-side translation (architecture §3), so this page needs no
 * catalogue. All content is static (no user data), so no escaping applies;
 * `locale`/`purpose` come from fixed enums.
 */

export type MagicLinkLandingKind = "signup" | "login";

interface LandingContent {
  title: string;
  heading: string;
  intro: string;
  cta: string;
}

const CONTENT: Record<MagicLinkLandingKind, Record<Locale, LandingContent>> = {
  signup: {
    nl: {
      title: "Activeer je account — Bowerbird",
      heading: "Activeer je account",
      intro:
        "Je hebt een uitnodiging ingewisseld en een bevestigingslink per e-mail ontvangen. Klik op de knop om je account te activeren.",
      cta: "Activeer je account",
    },
    fr: {
      title: "Activez votre compte — Bowerbird",
      heading: "Activez votre compte",
      intro:
        "Vous avez échangé une invitation et reçu un lien de confirmation par e-mail. Cliquez sur le bouton pour activer votre compte.",
      cta: "Activez votre compte",
    },
    en: {
      title: "Activate your account — Bowerbird",
      heading: "Activate your account",
      intro:
        "You redeemed an invitation and received a confirmation link by email. Click the button to activate your account.",
      cta: "Activate your account",
    },
  },
  login: {
    nl: {
      title: "Log in bij Bowerbird",
      heading: "Log in bij Bowerbird",
      intro: "Je hebt een inloglink per e-mail ontvangen. Klik op de knop om in te loggen.",
      cta: "Log in",
    },
    fr: {
      title: "Connexion à Bowerbird",
      heading: "Connexion à Bowerbird",
      intro:
        "Vous avez reçu un lien de connexion par e-mail. Cliquez sur le bouton pour vous connecter.",
      cta: "Se connecter",
    },
    en: {
      title: "Sign in to Bowerbird",
      heading: "Sign in to Bowerbird",
      intro: "You received a sign-in link by email. Click the button to sign in.",
      cta: "Sign in",
    },
  },
};

/**
 * Render the confirmation page. The form has no `action` — it POSTs to the
 * current URL (the same token path), which is what consumes the link.
 *
 * Visually this is the paper material system in miniature (design.md §3.7):
 * warm paper, a surface card with a hairline rule, serif display heading,
 * clay primary action, and the bower arc as the one motif. Everything is
 * inline — no fonts, images or scripts are fetched, which keeps the page's
 * `default-src 'none'` CSP honest and works with the email-link scanners
 * the GET/POST split exists for.
 */
export function renderMagicLinkLanding(kind: MagicLinkLandingKind, locale: Locale): string {
  const t = CONTENT[kind][locale];
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>${t.title}</title>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'">
    <style>
      /* Self-hosted Newsreader Variable — the same committed subsets the web
       * app ships (apps/web/public/fonts), served from /fonts on this origin.
       * The serif display face is therefore guaranteed even on machines with
       * no serif fonts installed (the dev shell has none); the system stack
       * below stays as the fallback while the font loads. */
      @font-face {
        font-family: "Newsreader Variable";
        font-style: normal;
        font-display: swap;
        font-weight: 200 800;
        src: url("/fonts/newsreader-latin-wght-normal.woff2") format("woff2-variations");
        unicode-range: U+20-7E, U+A0-FF, U+131, U+152-153, U+1FA-1FB, U+22A-22D, U+2BC, U+2C6,
          U+2DA, U+2DC, U+300-304, U+308-30A, U+323, U+1EA0-1EA1, U+1EA4-1EAD, U+1EB8-1EB9,
          U+1EBE-1EC7, U+1ECC-1ECD, U+1ED0-1ED9, U+2013-2014, U+2018-201A, U+201C-201E,
          U+2022, U+2026, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+2215;
      }
      @font-face {
        font-family: "Newsreader Variable";
        font-style: normal;
        font-display: swap;
        font-weight: 200 800;
        src: url("/fonts/newsreader-latin-ext-wght-normal.woff2") format("woff2-variations");
        unicode-range: U+20, U+A0, U+100-130, U+134-148, U+14A-151, U+154-17E, U+18F, U+192,
          U+1A0-1A1, U+1AF-1B0, U+1C4-1CC, U+1E6-1E7, U+1EA-1EB, U+1FA-21B, U+22A-22D,
          U+230-233, U+237, U+259, U+2B9-2BA, U+2BC, U+2C7, U+2DD, U+300-301, U+303-304,
          U+308-309, U+323, U+1E80-1E85, U+1E9E, U+1EF2-1EF9, U+2020, U+20A1, U+20A3-20A4,
          U+20A6-20A7, U+20A9, U+20AB, U+20AD, U+20B1-20B2, U+20B5, U+20B9-20BA, U+20BC-20BD;
      }

      /* design tokens (docs/design.md §2): paper #fbf8f2, surface #fffefb,
         rule #e7dcc9, ink #2a211b, ink-muted #6e6157, clay #9c4221. */
      body {
        margin: 0;
        padding: 32px 20px;
        background: #fbf8f2;
        color: #2a211b;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        font-size: 1rem;
        line-height: 1.6;
      }
      .card {
        max-width: 34rem;
        margin: 0 auto;
        background: #fffefb;
        border: 1px solid #e7dcc9;
        border-radius: 10px;
        padding: 40px 36px;
      }
      .mark { color: #9c4221; width: 72px; height: 48px; display: block; margin: 0 0 20px; }
      .brand {
        font-family: "Newsreader Variable", ui-serif, Georgia, "Times New Roman", serif;
        font-size: 1.0625rem;
        letter-spacing: 0.01em;
        color: #2a211b;
        margin: 0 0 20px;
      }
      h1 {
        font-family: "Newsreader Variable", ui-serif, Georgia, "Times New Roman", serif;
        font-weight: 500;
        font-size: 1.75rem;
        line-height: 1.25;
        margin: 0 0 12px;
      }
      p { margin: 0 0 28px; color: #2a211b; }
      button {
        background: #9c4221;
        color: #fff;
        border: 0;
        border-radius: 8px;
        padding: 12px 22px;
        font-size: 1rem;
        font-weight: 500;
        cursor: pointer;
      }
      button:hover { background: #84351a; }
      button:focus-visible { outline: 2px solid #9c4221; outline-offset: 3px; }
    </style>
  </head>
  <body>
    <main class="card">
      <svg class="mark" aria-hidden="true" focusable="false" viewBox="0 0 96 64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M8 60C12 28 32 10 48 10s36 18 40 50" />
        <path d="M24 60c2-18 10-30 24-30s22 12 24 30" />
        <circle cx="30" cy="34" r="2.5" />
        <circle cx="48" cy="22" r="2.5" />
        <circle cx="66" cy="34" r="2.5" />
        <path d="M40 46c1.5-3 4.5-3 6 0s1.5 7-3 7-4.5-4-3-7Z" />
      </svg>
      <p class="brand">Bowerbird</p>
      <h1>${t.heading}</h1>
      <p>${t.intro}</p>
      <form method="post">
        <button type="submit">${t.cta}</button>
      </form>
    </main>
  </body>
</html>`;
}
