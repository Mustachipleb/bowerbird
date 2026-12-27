import type { ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import axe from "axe-core";

import i18n from "~/i18n/config";
import CheckEmailPage from "~/routes/$lang.check-email";
import MagicLinkErrorPage from "~/routes/$lang.magic-link-error";
import NotFoundPage from "~/components/NotFoundPage";
import { ErrorBoundary } from "~/root";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
});

/**
 * The quiet correspondence + error/empty states (character pass P6-4,
 * HANDOFF §5B): the auth letter card carries its letterhead and the wax
 * seal; the failed-link and 404 states stay kind and intentional — motifs
 * plus calm copy, never blame, never urgency. These pages are static (no
 * API/session), so the tests render them directly.
 */
function renderAt(path: string, ui: ReactElement): { container: HTMLElement } {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:lang/check-email" element={ui} />
        <Route path="/:lang/magic-link-error" element={ui} />
        <Route path="*" element={ui} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("auth correspondence (P6-4)", () => {
  it("check-email: the letter is sealed and on its way (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/check-email", <CheckEmailPage />);

    expect(await screen.findByRole("heading", { name: "Check je mailbox" })).toBeDefined();
    // The wax-seal confirmation line — no clocks, no countdown.
    expect(screen.getByText("Je brief is verzegeld en onderweg.")).toBeDefined();
    // The letterhead: the letter card's decorative motifs are aria-hidden.
    const svgs = [...container.querySelectorAll("svg")];
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("magic-link-error: a folded note, two calm next steps (nl)", async () => {
    await i18n.changeLanguage("nl");
    renderAt("/nl/magic-link-error", <MagicLinkErrorPage />);

    expect(await screen.findByRole("heading", { name: "Deze link werkt niet meer" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Vraag een nieuwe inloglink aan" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Heb je een uitnodiging? Maak hem hier geldig" })).toBeDefined();
  });

  it("404: a perched bird and a kind exit (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/does-not-exist", <NotFoundPage />);

    expect(await screen.findByRole("heading", { name: "Pagina niet gevonden" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Naar de startpagina" })).toBeDefined();
    for (const svg of container.querySelectorAll("svg")) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("the route 404 boundary carries the same vignette (nl)", async () => {
    await i18n.changeLanguage("nl");
    // isRouteErrorResponse checks the shape, not the constructor — this is
    // the 404 the data router throws for an unmatched route.
    const notFoundError = {
      status: 404,
      statusText: "Not Found",
      internal: true,
      data: null,
    };
    const { container } = render(
      <MemoryRouter initialEntries={["/nl/does-not-exist"]}>
        <ErrorBoundary error={notFoundError} params={{ lang: "nl" }} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Pagina niet gevonden" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Naar de startpagina" })).toBeDefined();
    for (const svg of container.querySelectorAll("svg")) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("accessibility (axe — zero serious/critical violations)", () => {
  it.each([
    ["/nl/check-email", <CheckEmailPage />],
    ["/nl/magic-link-error", <MagicLinkErrorPage />],
    ["/nl/does-not-exist", <NotFoundPage />],
  ] as Array<[string, ReactElement]>)("%s has no serious/critical violations", async (path, ui) => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt(path, ui);
    const results = await axe.run(container);
    const serious = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(serious).toEqual([]);
  });
});