import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import i18n from "~/i18n/config";
import SmokePage from "~/components/SmokePage";
import { isSupportedLocale, pathWithLocale } from "~/i18n/locales";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(cleanup);

function renderAt(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <SmokePage />
    </MemoryRouter>,
  );
}

describe("SmokePage (M0 smoke test)", () => {
  it("renders the Dutch catalogue by default", async () => {
    await i18n.changeLanguage("nl");
    renderAt("/nl");
    expect(screen.getByRole("heading", { name: "Bowerbird wordt gebouwd" })).toBeDefined();
  });

  it("renders French when the language is switched", async () => {
    await i18n.changeLanguage("fr");
    renderAt("/fr");
    expect(
      screen.getByRole("heading", { name: "Bowerbird est en cours de construction" }),
    ).toBeDefined();
  });

  it("renders English when the language is switched", async () => {
    await i18n.changeLanguage("en");
    renderAt("/en");
    expect(screen.getByRole("heading", { name: "Bowerbird is being built" })).toBeDefined();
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
