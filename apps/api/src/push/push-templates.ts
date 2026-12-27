import type { Locale } from "@bowerbird/contracts";

import type { PushKind } from "@bowerbird/contracts";

/**
 * Web push payloads (M6, TODO P4-2) — the push twin of the notification
 * emails (`auth/email-templates.ts`), same copy rules and the same two
 * event kinds that exist in the whole product.
 *
 * Payload policy (privacy floor): a push shows on a lock screen, so it
 * carries **neutral, localized text only** — never a message body, never a
 * member name, never anything derived. `url` is used by the service worker
 * on click; it points at the app, not at content. The service worker
 * renders `title`/`body` verbatim and ignores anything else.
 */

/** The app title on the lock screen — brand only, no locale needed. */
export const PUSH_TITLE = "Bowerbird";

const PUSH_TEMPLATES: Record<PushKind, Record<Locale, string>> = {
  newMatch: {
    nl: "Je hebt een nieuwe match.",
    fr: "Vous avez un nouveau match.",
    en: "You have a new match.",
  },
  newMessage: {
    nl: "Je hebt een nieuw bericht.",
    fr: "Vous avez un nouveau message.",
    en: "You have a new message.",
  },
};

/** The wire payload the service worker receives (neutral by construction). */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
}

/** Render the neutral localized payload for a kind/locale/target. Pure. */
export function renderPushPayload(kind: PushKind, locale: Locale, url: string): PushPayload {
  return { title: PUSH_TITLE, body: PUSH_TEMPLATES[kind][locale], url };
}
