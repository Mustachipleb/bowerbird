import { LOCALES, PUSH_KINDS } from "@bowerbird/contracts";

import { PUSH_TITLE, renderPushPayload } from "./push-templates.js";

/**
 * Push payload templates (M6, TODO P4-2): the lock-screen privacy floor.
 * A push shows on a screen the member does not control — the payload can
 * only ever be a neutral, localized string plus a target URL. These tests
 * pin that shape the same way the email-template specs do.
 */
describe("push payload templates", () => {
  const url = "https://app.example.org/nl/conversations";

  it("renders every kind × locale combination with the neutral copy", () => {
    for (const kind of PUSH_KINDS) {
      for (const locale of LOCALES) {
        const payload = renderPushPayload(kind, locale, url);
        expect(payload.title).toBe(PUSH_TITLE);
        expect(payload.body.length).toBeGreaterThan(0);
        expect(payload.url).toBe(url);
      }
    }
  });

  it("the two kinds differ in every locale (no placeholder reuse)", () => {
    for (const locale of LOCALES) {
      const match = renderPushPayload("newMatch", locale, url);
      const message = renderPushPayload("newMessage", locale, url);
      expect(match.body).not.toBe(message.body);
    }
  });

  it("carries no message content, no names, no counts — only the fixed strings", () => {
    // The payload is exactly three fields; anything else (a preview, a
    // nickname, a counter) would be lock-screen leakage.
    for (const kind of PUSH_KINDS) {
      for (const locale of LOCALES) {
        const payload = renderPushPayload(kind, locale, url);
        expect(Object.keys(payload).sort()).toEqual(["body", "title", "url"]);
        // Body is one of the four fixed template strings — nothing derived.
        const fixed = [
          "Je hebt een nieuwe match.",
          "Vous avez un nouveau match.",
          "You have a new match.",
          "Je hebt een nieuw bericht.",
          "Vous avez un nouveau message.",
          "You have a new message.",
        ];
        expect(fixed).toContain(payload.body);
      }
    }
  });

  it("contains no urgency bait (spec §2.3 — same ban list as the emails)", () => {
    const banned = [
      "expire soon",
      "vervalt binnen",
      "last chance",
      "don't miss",
      "act now",
      "binnen 24 uur",
      "urgent",
      "liked you",
    ];
    for (const kind of PUSH_KINDS) {
      for (const locale of LOCALES) {
        const payload = renderPushPayload(kind, locale, url);
        const combined = `${payload.title} ${payload.body}`.toLowerCase();
        for (const phrase of banned) {
          expect(combined).not.toContain(phrase);
        }
      }
    }
  });
});
