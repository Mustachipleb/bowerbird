import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import axe from "axe-core";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import FundingPage from "~/routes/$lang.funding";
import SafetyPage from "~/routes/$lang.safety";
import GuidelinesPage from "~/routes/$lang.guidelines";
import HowItWorksPage from "~/routes/$lang.how-it-works";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The public Funding & Promises / safety / community-guidelines pages
 * (TODO P4-3). These are static (no API/session), so the tests render them
 * directly and assert: the translated content lands in nl/fr/en, no raw i18n
 * keys leak, the honest placeholders are in place (no fabricated financial
 * figures), and the markup is accessibility-clean (axe).
 */

function renderAt(path: string, ui: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={createQueryClient()}>
        <Routes>
          <Route path="/:lang/funding" element={ui} />
          <Route path="/:lang/safety" element={ui} />
          <Route path="/:lang/guidelines" element={ui} />
          <Route path="/:lang/how-it-works" element={ui} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** Raw i18n key paths (e.g. "funding.title") must never reach the DOM. */
function expectNoRawKeys(container: HTMLElement) {
  const text = container.textContent ?? "";
  expect(text).not.toMatch(/\b(footer|funding|safetyResources|guidelines|howItWorks)\.[a-zA-Z]/);
}

describe("FundingPage (public, spec §8)", () => {
  it("renders the promises, the dues process and honest placeholders (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/funding", <FundingPage />);

    expect(await screen.findByRole("heading", { name: "Financiering & beloften" })).toBeDefined();
    // Structure + current funding (founding team + donations).
    expect(screen.getByRole("heading", { name: "Hoe we georganiseerd zijn" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Hoe we gefinancierd worden" })).toBeDefined();
    expect(screen.getByText("Geen advertenties.")).toBeDefined();
    expect(screen.getByText("Geen dataverkoop — ooit.")).toBeDefined();
    // Publication layouts (character pass P6-2): the promises sit on a
    // printed plate with an eyebrow, and the page carries a pull quote.
    expect(screen.getByText("De beloften")).toBeDefined();
    expect(
      screen.getByText(
        "Geen advertenties, geen verkoop van data, geen pay-to-win — het inkomstenmodel is de belofte.",
      ),
    ).toBeDefined();
    // The §8.1 dues process (five committed steps) + guarantees.
    expect(screen.getByRole("heading", { name: "Als er ooit ledenbijdragen komen" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Onze garanties" })).toBeDefined();
    // Honest financials: a "to be published" placeholder for EACH metric
    // (costs, donations, runway) — NOT a fabricated number.
    expect(screen.getAllByText("Nog te publiceren")).toHaveLength(3);
    expect(container.textContent).not.toMatch(/€\s?\d/);
    expectNoRawKeys(container);
  });

  it("renders the fr surface (formal vous)", async () => {
    await i18n.changeLanguage("fr");
    const { container } = renderAt("/fr/funding", <FundingPage />);
    expect(await screen.findByRole("heading", { name: "Financement & promesses" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Nos garanties" })).toBeDefined();
    expect(screen.getAllByText("À publier")).toHaveLength(3);
    expectNoRawKeys(container);
  });

  it("renders the en surface", async () => {
    await i18n.changeLanguage("en");
    const { container } = renderAt("/en/funding", <FundingPage />);
    expect(await screen.findByRole("heading", { name: "Funding & Promises" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Our guarantees" })).toBeDefined();
    expect(screen.getAllByText("To be published")).toHaveLength(3);
    expectNoRawKeys(container);
  });

  it("links to the other public pages from the footer", async () => {
    await i18n.changeLanguage("nl");
    renderAt("/nl/funding", <FundingPage />);
    const nav = await screen.findByRole("navigation", { name: "Openbare pagina's" });
    expect(nav).toBeDefined();
    // Safety, guidelines and transparency are all reachable from the footer.
    expect(document.querySelector('a[href="/nl/safety"]')).toBeTruthy();
    expect(document.querySelector('a[href="/nl/guidelines"]')).toBeTruthy();
    expect(document.querySelector('a[href="/nl/transparency"]')).toBeTruthy();
  });
});

describe("SafetyPage (public, spec §4.6/§6)", () => {
  it("renders the structural safety model + emergency guidance (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/safety", <SafetyPage />);

    expect(await screen.findByRole("heading", { name: "Safety & support" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Safety is structureel" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Veilig ontmoeten" })).toBeDefined();
    // The only external number cited is the real pan-European 112 — no
    // fabricated helpline URLs/numbers.
    expect(screen.getByText(/112 in België en de Europese Unie/)).toBeDefined();
    // Publication layouts (P6-2): plate eyebrow + pull quote.
    expect(screen.getByText("Het model zoals het gebouwd is")).toBeDefined();
    expect(
      screen.getByText("Blokkeren is stil ontworpen — beide kanten zien elkaar simpelweg niet meer."),
    ).toBeDefined();
    // Honest external-resources status (being built out), no invented links.
    expect(screen.getByRole("heading", { name: "Externe bronnen" })).toBeDefined();
    expectNoRawKeys(container);
  });

  it("renders the fr surface", async () => {
    await i18n.changeLanguage("fr");
    const { container } = renderAt("/fr/safety", <SafetyPage />);
    expect(await screen.findByRole("heading", { name: "Sécurité & assistance" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "La sécurité est structurelle" })).toBeDefined();
    expectNoRawKeys(container);
  });
});

describe("GuidelinesPage (public, spec §6)", () => {
  it("renders the principles + an honest co-creation status (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/guidelines", <GuidelinesPage />);

    expect(await screen.findByRole("heading", { name: "Gedragsregels" })).toBeDefined();
    // The honest co-creation note: founding-team draft, NOT member co-created.
    expect(screen.getByRole("heading", { name: "Co-creatiestatus (eerlijk)" })).toBeDefined();
    expect(screen.getByText(/nog niet door leden co-creërd, en we veinzen dat niet/)).toBeDefined();
    // The structural principles mirror what the machinery already enforces.
    expect(screen.getByRole("heading", { name: "Waar we voor staan" })).toBeDefined();
    expect(screen.getByText("Bilaterale opt-in")).toBeDefined();
    // Publication layouts (P6-2): pull quote above the principles.
    expect(screen.getByText("Ongevraagd contact bestaat hier niet.")).toBeDefined();
    expectNoRawKeys(container);
  });

  it("renders the fr surface", async () => {
    await i18n.changeLanguage("fr");
    const { container } = renderAt("/fr/guidelines", <GuidelinesPage />);
    expect(await screen.findByRole("heading", { name: "Règles de la communauté" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Statut de co-création (honnête)" })).toBeDefined();
    expectNoRawKeys(container);
  });
});

describe("HowItWorksPage (public, character pass P6-3)", () => {
  it("explains declared-only matching, one yes/day and silent non-matches (nl)", async () => {
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/how-it-works", <HowItWorksPage />);

    expect(await screen.findByRole("heading", { name: "Hoe introducties werken" })).toBeDefined();
    // The four steps, in plain language.
    expect(screen.getByRole("heading", { name: /Je verklaart jezelf/ })).toBeDefined();
    expect(screen.getByRole("heading", { name: /Drie tot vijf mensen per dag/ })).toBeDefined();
    expect(screen.getByRole("heading", { name: /Eén ja per dag/ })).toBeDefined();
    expect(screen.getByRole("heading", { name: /Ja is altijd alleen ja/ })).toBeDefined();
    // The public promises visual summary.
    expect(screen.getByRole("heading", { name: "De beloften erachter" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Geen swipen" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Geen scores" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Geen druk" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Geen advertenties, geen pay-to-win" })).toBeDefined();
    // No scores, percentages or completeness signals anywhere (spec §2/§4.2).
    expect(container.textContent).not.toMatch(/\d+\s?%/);
    expectNoRawKeys(container);
  });

  it("renders the fr surface (formal vous)", async () => {
    await i18n.changeLanguage("fr");
    const { container } = renderAt("/fr/how-it-works", <HowItWorksPage />);
    expect(await screen.findByRole("heading", { name: "Comment fonctionnent les introductions" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Un oui par jour" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Pas de swipe" })).toBeDefined();
    expectNoRawKeys(container);
  });
});

describe("accessibility (axe — zero serious/critical violations)", () => {
  it("the three public pages have no serious/critical violations", async () => {
    const cases: Array<[string, ReactElement, string]> = [
      ["/nl/funding", <FundingPage />, "Financiering & beloften"],
      ["/nl/safety", <SafetyPage />, "Safety & support"],
      ["/nl/guidelines", <GuidelinesPage />, "Gedragsregels"],
      ["/nl/how-it-works", <HowItWorksPage />, "Hoe introducties werken"],
    ];
    await i18n.changeLanguage("nl");
    for (const [path, ui, heading] of cases) {
      const { container, unmount } = renderAt(path, ui);
      await screen.findByRole("heading", { name: heading });
      const result = await axe.run(container);
      const blocking = result.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      if (result.violations.length > 0) {
        console.warn(
          `[axe] ${path}: ${result.violations.length} violation(s): ` +
            result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
        );
      }
      expect(
        blocking,
        `${path}: ${JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))}`,
      ).toEqual([]);
      unmount();
    }
  });
});
