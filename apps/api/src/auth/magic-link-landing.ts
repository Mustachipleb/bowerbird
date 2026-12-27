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
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'">
    <style>
      body { margin: 0; padding: 24px; background: #fafaf9; font-family: system-ui, sans-serif; color: #1c1917; }
      main { max-width: 32rem; margin: 0 auto; }
      .brand { font-size: 0.875rem; letter-spacing: 0.05em; text-transform: uppercase; color: #065f46; margin: 0 0 8px; }
      h1 { font-size: 1.5rem; margin: 0 0 16px; }
      p { font-size: 1rem; line-height: 1.6; margin: 0 0 24px; }
      button { background: #065f46; color: #ffffff; border: 0; padding: 12px 20px; border-radius: 8px; font-size: 1rem; font-weight: 500; cursor: pointer; }
      button:hover { background: #064e3b; }
    </style>
  </head>
  <body>
    <main>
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
