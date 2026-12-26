import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";

import i18n from "~/i18n/config";
import { isSupportedLocale, pathWithLocale } from "~/i18n/locales";
import { createQueryClient } from "~/lib/session";
import { LandingPage } from "~/components/LandingPage";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A session the contracts' sessionResponseSchema accepts. */
const SESSION = {
  id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderLanding() {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={createQueryClient()}>
        <LandingPage locale="nl" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("LandingPage (M1)", () => {
  it("shows the two doors when signed out, in Dutch", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("nl");
    renderLanding();
    expect(
      await screen.findByRole("heading", { name: "Een dating community zonder spelletjes" }),
    ).toBeDefined();
    expect(await screen.findByText("Ik heb een uitnodiging")).toBeDefined();
    expect(screen.getByText("Ik ben al lid")).toBeDefined();
  });

  it("shows the two doors in French", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("fr");
    renderLanding();
    expect(await screen.findByText("J'ai une invitation")).toBeDefined();
    expect(screen.getByText("Je suis déjà membre")).toBeDefined();
  });

  it("shows the two doors in English", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("en");
    renderLanding();
    expect(await screen.findByText("I have an invite")).toBeDefined();
    expect(screen.getByText("I'm already a member")).toBeDefined();
  });

  it("shows the signed-in state with the account link", async () => {
    stubFetch(200, SESSION);
    await i18n.changeLanguage("nl");
    renderLanding();
    expect(await screen.findByText("Je bent ingelogd als duo@bowerbird.test.")).toBeDefined();
    expect(screen.getByText("Naar je account")).toBeDefined();
    // Members are already in the community: the interest form is for
    // signed-out visitors only.
    expect(screen.queryByText("Nog geen uitnodiging?")).toBeNull();
  });
});

describe("locale helpers", () => {
  it("accepts only nl/fr/en", () => {
    expect(isSupportedLocale("nl")).toBe(true);
    expect(isSupportedLocale("fr")).toBe(true);
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("de")).toBe(false);
    expect(isSupportedLocale(undefined)).toBe(false);
  });

  it("swaps or adds the locale segment", () => {
    expect(pathWithLocale("/nl", "fr")).toBe("/fr");
    expect(pathWithLocale("/en", "de" as never)).toBe("/de");
    expect(pathWithLocale("/", "nl")).toBe("/nl");
  });
});
