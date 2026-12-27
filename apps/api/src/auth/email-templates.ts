import type { Locale } from "@bowerbird/contracts";

/**
 * Magic-link email templates, localized in nl/fr/en (architecture §3:
 * "translated emails server-side too"). Copy follows the product tone:
 * plain, kind, no urgency bait — a magic link expires quietly (spec §2.3:
 * no engineered urgency, no countdowns in communications).
 */

export type MagicLinkKind = "signup" | "login";

interface TemplateContent {
  subject: string;
  heading: string;
  intro: string;
  cta: string;
  /** May contain the `{{minutes}}` placeholder (the configured TTL). */
  outro: string;
}

const TEMPLATES: Record<MagicLinkKind, Record<Locale, TemplateContent>> = {
  signup: {
    nl: {
      subject: "Je Bowerbird-uitnodiging",
      heading: "Welkom bij Bowerbird",
      intro:
        "Je hebt een uitnodiging ingewisseld. Klik op de knop hieronder om je account te activeren.",
      cta: "Activeer je account",
      outro:
        "Deze link is {{minutes}} minuten geldig en één keer bruikbaar. Je kunt de link altijd opnieuw aanvragen met je uitnodigingscode.",
    },
    fr: {
      subject: "Votre invitation Bowerbird",
      heading: "Bienvenue sur Bowerbird",
      intro:
        "Vous avez échangé une invitation. Cliquez sur le bouton ci-dessous pour activer votre compte.",
      cta: "Activez votre compte",
      outro:
        "Ce lien est valable {{minutes}} minutes et utilisable une seule fois. Vous pouvez toujours redemander un lien avec votre code d'invitation.",
    },
    en: {
      subject: "Your Bowerbird invitation",
      heading: "Welcome to Bowerbird",
      intro: "You redeemed an invitation. Click the button below to activate your account.",
      cta: "Activate your account",
      outro:
        "This link is valid for {{minutes}} minutes and works once. You can always request a new link with your invite code.",
    },
  },
  login: {
    nl: {
      subject: "Je Bowerbird-inloglink",
      heading: "Inloggen bij Bowerbird",
      intro: "Klik op de knop hieronder om in te loggen.",
      cta: "Log in",
      outro:
        "Deze link is {{minutes}} minuten geldig en één keer bruikbaar. Log je niet zelf in? Negeer dan dit bericht — er is niets mis.",
    },
    fr: {
      subject: "Votre lien de connexion Bowerbird",
      heading: "Connexion à Bowerbird",
      intro: "Cliquez sur le bouton ci-dessous pour vous connecter.",
      cta: "Se connecter",
      outro:
        "Ce lien est valable {{minutes}} minutes et utilisable une seule fois. Vous n'essayez pas de vous connecter ? Ignorez ce message — rien n'est grave.",
    },
    en: {
      subject: "Your Bowerbird sign-in link",
      heading: "Sign in to Bowerbird",
      intro: "Click the button below to sign in.",
      cta: "Sign in",
      outro:
        "This link is valid for {{minutes}} minutes and works once. Not trying to sign in? Ignore this message — nothing is wrong.",
    },
  },
};

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Render a magic-link email for the given kind/locale/URL (plain + HTML). */
export function renderMagicLinkEmail(
  kind: MagicLinkKind,
  locale: Locale,
  url: string,
  ttlMinutes: number,
): RenderedEmail {
  const t = TEMPLATES[kind][locale];
  // The configured TTL is interpolated, never hardcoded (audit F6): the
  // email must say what the links actually do.
  const outro = t.outro.replaceAll("{{minutes}}", String(ttlMinutes));
  const text = [t.heading, "", t.intro, "", url, "", outro].join("\n");
  const html = `<!doctype html>
<html lang="${locale}">
  <body style="margin:0;padding:24px;background:#fafaf9;font-family:system-ui,sans-serif;color:#1c1917">
    <main style="max-width:32rem;margin:0 auto">
      <p style="font-size:0.875rem;letter-spacing:0.05em;text-transform:uppercase;color:#065f46;margin:0 0 8px">Bowerbird</p>
      <h1 style="font-size:1.5rem;margin:0 0 16px">${t.heading}</h1>
      <p style="font-size:1rem;line-height:1.6;margin:0 0 24px">${t.intro}</p>
      <p style="margin:0 0 24px">
        <a href="${url}" style="display:inline-block;background:#065f46;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:500">${t.cta}</a>
      </p>
      <p style="font-size:0.875rem;line-height:1.6;color:#57534e;margin:0">${outro}</p>
    </main>
  </body>
</html>`;
  return { subject: t.subject, text, html };
}

// --- conversation notifications (M4, spec §4.5) -----------------------------------

/**
 * The only notification kinds that exist: "new match" and "new message".
 * There is deliberately no "someone liked you", no reminder and no
 * re-engagement kind — the product sends nothing else (product decision
 * 2026-12-26), and the template table cannot carry a kind that is not here.
 *
 * Copy rules (same tone as the magic links): plain, kind, no urgency bait,
 * no content preview (the email never quotes a message body or a name —
 * it links to the app), and every email says how to turn notifications off.
 */
export type NotificationKind = "newMatch" | "newMessage";

const NOTIFICATION_TEMPLATES: Record<NotificationKind, Record<Locale, TemplateContent>> = {
  newMatch: {
    nl: {
      subject: "Je hebt een match",
      heading: "Je hebt een match",
      intro:
        "Jullie hebben allebei ja gezegd. Jullie gesprek staat voor je open — met een opener gebaseerd op wat jullie delen.",
      cta: "Open je gesprekken",
      outro:
        "Je krijgt alleen e-mail over notificaties als je daar zelf voor kiest. Alles staat in je accountinstellingen.",
    },
    fr: {
      subject: "Vous avez un match",
      heading: "Vous avez un match",
      intro:
        "Vous avez tous les deux dit oui. Votre conversation est ouverte — avec une intro basée sur ce que vous partagez.",
      cta: "Ouvrir vos conversations",
      outro:
        "Vous ne recevez d'e-mails que si vous le choisissez. Tout se gère dans les paramètres de votre compte.",
    },
    en: {
      subject: "You have a match",
      heading: "You have a match",
      intro:
        "You both said yes. Your conversation is open — with an opener based on what you share.",
      cta: "Open your conversations",
      outro: "You only get email if you choose to. Everything is in your account settings.",
    },
  },
  newMessage: {
    nl: {
      subject: "Nieuw bericht",
      heading: "Nieuw bericht",
      intro: "Je hebt een nieuw bericht in een van je gesprekken.",
      cta: "Lees je gesprek",
      outro:
        "Je krijgt alleen e-mail over notificaties als je daar zelf voor kiest. Alles staat in je accountinstellingen.",
    },
    fr: {
      subject: "Nouveau message",
      heading: "Nouveau message",
      intro: "Vous avez un nouveau message dans l'une de vos conversations.",
      cta: "Lire votre conversation",
      outro:
        "Vous ne recevez d'e-mails que si vous le choisissez. Tout se gère dans les paramètres de votre compte.",
    },
    en: {
      subject: "New message",
      heading: "New message",
      intro: "You have a new message in one of your conversations.",
      cta: "Read your conversation",
      outro: "You only get email if you choose to. Everything is in your account settings.",
    },
  },
};

/** Render a conversation-notification email for the given kind/locale/URL. */
export function renderNotificationEmail(
  kind: NotificationKind,
  locale: Locale,
  url: string,
): RenderedEmail {
  const t = NOTIFICATION_TEMPLATES[kind][locale];
  const text = [t.heading, "", t.intro, "", url, "", t.outro].join("\n");
  const html = `<!doctype html>
<html lang="${locale}">
  <body style="margin:0;padding:24px;background:#fafaf9;font-family:system-ui,sans-serif;color:#1c1917">
    <main style="max-width:32rem;margin:0 auto">
      <p style="font-size:0.875rem;letter-spacing:0.05em;text-transform:uppercase;color:#065f46;margin:0 0 8px">Bowerbird</p>
      <h1 style="font-size:1.5rem;margin:0 0 16px">${t.heading}</h1>
      <p style="font-size:1rem;line-height:1.6;margin:0 0 24px">${t.intro}</p>
      <p style="margin:0 0 24px">
        <a href="${url}" style="display:inline-block;background:#065f46;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:500">${t.cta}</a>
      </p>
      <p style="font-size:0.875rem;line-height:1.6;color:#57534e;margin:0">${t.outro}</p>
    </main>
  </body>
</html>`;
  return { subject: t.subject, text, html };
}
