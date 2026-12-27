import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import axe from "axe-core";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import { LandingPage } from "~/components/LandingPage";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

/**
 * Redesigned landing (docs/design.md §5, feat/design Phase 1+landing):
 * structure and accessibility of the new markup. Copy-key parity is covered
 * by i18n.test.tsx; the real-browser axe gate runs in the e2e suite.
 */
describe("LandingPage (redesign)", () => {
  it("has exactly one h1, door cards with expectations, and the interest notice", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("nl");
    renderLanding();

    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Een dating community zonder spelletjes");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    // Both doors render as cards with their one-line expectation — once the
    // session query settles (the signed-out state is asynchronous).
    expect(await screen.findByText("Ik heb een uitnodiging")).toBeDefined();
    expect(screen.getByText("Vul je code in en stel je bower in.")).toBeDefined();
    expect(screen.getByText("Ik ben al lid")).toBeDefined();
    expect(screen.getByText(/Log in met je e-mailadres/)).toBeDefined();

    // The "no queue number" promise is a visible notice, not just body copy.
    expect(screen.getByText(/Geen wachtrijnummer, geen aftelklok/)).toBeDefined();
  });

  it("has the common landing sections: how it works, promises, FAQ", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("nl");
    renderLanding();
    await screen.findByText("Ik heb een uitnodiging");

    // How it works: three editorial steps.
    expect(screen.getByRole("heading", { name: "Hoe Bowerbird werkt" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Je komt binnen via vertrouwen" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Je bouwt je bower" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Je ontmoet een paar mensen per dag" })).toBeDefined();

    // Promises: the anti-pattern list as olive checkmarks (design.md §5),
    // linking to the full Funding & Promises page.
    expect(screen.getByRole("heading", { name: "Wat Bowerbird niet is" })).toBeDefined();
    expect(screen.getByText("Geen swipe-economie — geen decks, geen oneindige feed.")).toBeDefined();
    expect(screen.getByText("Geen reclame en geen pay-to-win — gefinancierd door leden en donaties.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Lees de volledige beloften" }).getAttribute("href")).toBe(
      "/nl/funding",
    );

    // FAQ: five disclosed questions, no invented claims in the copy.
    expect(screen.getByRole("heading", { name: "Veelgestelde vragen" })).toBeDefined();
    const questions = screen.getAllByRole("group");
    expect(questions).toHaveLength(5);
    expect(screen.getByText("Is Bowerbird gratis?")).toBeDefined();
    expect(screen.getByText("Waar komen mijn gegevens terecht?")).toBeDefined();
  });

  it("keeps every decorative SVG hidden from AT", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("nl");
    const { container } = renderLanding();
    await screen.findByText("Ik heb een uitnodiging");

    const svgs = Array.from(container.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("focusable")).toBe("false");
    }
  });

  it("has zero serious/critical axe violations (signed out)", async () => {
    stubFetch(401, {});
    await i18n.changeLanguage("nl");
    const { container } = renderLanding();
    // Wait for the doors so axe runs on the settled signed-out state.
    await screen.findByText("Ik heb een uitnodiging");

    const result = await axe.run(container);
    const blocking = result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    if (result.violations.length > 0) {
      console.warn(
        `[axe] landing: ${result.violations.length} violation(s): ` +
          result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
      );
    }
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))).toEqual(
      [],
    );
  });
});