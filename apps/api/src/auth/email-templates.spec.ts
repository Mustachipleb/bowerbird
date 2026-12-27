import { LOCALES } from "@bowerbird/contracts";

import { renderMagicLinkEmail } from "./email-templates.js";

describe("magic-link email templates", () => {
  const url = "https://app.example.org/api/auth/magic-link/abc123";

  it("renders every locale × kind combination with the URL embedded", () => {
    for (const locale of LOCALES) {
      for (const kind of ["signup", "login"] as const) {
        const email = renderMagicLinkEmail(kind, locale, url, 15);
        expect(email.subject.length).toBeGreaterThan(0);
        expect(email.text).toContain(url);
        expect(email.html).toContain(url);
        expect(email.html).toContain(`lang="${locale}"`);
      }
    }
  });

  it("signup and login copy differ in every locale (no placeholder reuse)", () => {
    for (const locale of LOCALES) {
      const signup = renderMagicLinkEmail("signup", locale, url, 15);
      const login = renderMagicLinkEmail("login", locale, url, 15);
      expect(signup.subject).not.toBe(login.subject);
      expect(signup.text).not.toBe(login.text);
    }
  });

  it("interpolates the configured TTL, never a hardcoded one (audit F6)", () => {
    for (const locale of LOCALES) {
      for (const kind of ["signup", "login"] as const) {
        const email = renderMagicLinkEmail(kind, locale, url, 42);
        // The configured value shows up …
        expect(email.text).toContain("42");
        expect(email.html).toContain("42");
        // … and the raw placeholder never leaks into either rendering.
        expect(email.text).not.toContain("{{minutes}}");
        expect(email.html).not.toContain("{{minutes}}");
      }
    }
  });

  it("does not contain urgency bait (spec §2.3: no engineered urgency)", () => {
    const banned = [
      "expire soon",
      "vervalt binnen",
      "verpe",
      "last chance",
      "don't miss",
      "act now",
      "binnen 24 uur",
      "urgent",
    ];
    for (const locale of LOCALES) {
      for (const kind of ["signup", "login"] as const) {
        const email = renderMagicLinkEmail(kind, locale, url, 15);
        const combined = `${email.subject} ${email.text}`.toLowerCase();
        for (const phrase of banned) {
          expect(combined).not.toContain(phrase);
        }
      }
    }
  });

  it("HTML-escapes nothing dangerous: the URL is inserted verbatim (caller-built)", () => {
    // The URL is generated server-side from a random token; assert the
    // template does not mangle it.
    const email = renderMagicLinkEmail("login", "en", url, 15);
    expect(email.html).toContain(url);
  });
});