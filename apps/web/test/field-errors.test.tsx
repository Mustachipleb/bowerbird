import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import type { Profile } from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { ErrorBoundary } from "~/root";
import { createQueryClient } from "~/lib/session";
import { fieldIssueMessage } from "~/lib/field-errors";
import { IntakeForm } from "~/components/IntakeForm";
import { DealbreakersSection } from "~/components/bower/DealbreakersSection";
import { QuestionnaireSection } from "~/components/bower/QuestionnaireSection";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Translate through the initialized instance, as the app does at render. */
function t(key: string, options?: Record<string, string | number | boolean | undefined>) {
  return (options === undefined ? i18n.t(key) : i18n.t(key, options)) as string;
}

/** happy-dom's URL setter (not in the default Window type). */
function setUrl(url: string) {
  (window as unknown as { happyDOM: { setURL(value: string): void } }).happyDOM.setURL(url);
}

// --- Server envelopes: exactly what the API's ZodPipe puts on the wire ----

const EMAIL_ENVELOPE = {
  code: "validation_failed",
  message: "Validation failed",
  fields: {
    email: [
      {
        code: "invalid_format",
        message: 'Invalid email: expected string at "email"',
        params: { format: "email", origin: "string" },
      },
    ],
  },
};

const CHILDREN_ENVELOPE = {
  code: "validation_failed",
  message: "Validation failed",
  fields: {
    "dealbreakers.children.position": [
      {
        code: "invalid_value",
        message: 'Invalid option: expected one of "want"|"dont_want"|"unsure"',
      },
    ],
  },
};

const VALUES_ENVELOPE = {
  code: "validation_failed",
  message: "Validation failed",
  fields: {
    // The uniqueness refine on the values array is pathless.
    _: [{ code: "custom", message: "Values must be unique", params: { rule: "valuesUnique" } }],
  },
};

/** An empty profile the contracts' profileSchema accepts. */
const PROFILE: Profile = {
  userId: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  gender: null,
  genderNote: null,
  pronouns: null,
  attraction: [],
  languages: [],
  intent: null,
  relationshipStyle: null,
  birthYear: null,
  city: null,
  bio: null,
  ageRangeMin: null,
  ageRangeMax: null,
  dealbreakers: {},
  questionnaire: {},
  updatedAt: "2026-12-26T00:00:00.000Z",
};

function stubFetchReturning(status: number, body: unknown) {
  const payload = JSON.stringify(body);
  const fetchMock = vi.fn(
    async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(payload, { status, headers: { "Content-Type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** A stub that answers every PUT /api/me/profile with the given envelope. */
function stubProfilePut(envelope: unknown) {
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/me/profile" && (init?.method ?? "GET") === "PUT") {
      return new Response(JSON.stringify(envelope), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function withProviders(ui: ReactElement) {
  return render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);
}

// --- The pure translator ---------------------------------------------------

describe("fieldIssueMessage (audit F3)", () => {
  const ISSUES = {
    email: {
      code: "invalid_format",
      message: 'Invalid email: expected string at "email"',
      params: { format: "email" },
    },
    shortCity: {
      code: "too_small",
      message: "Too small: expected string to have >=2 characters",
      params: { origin: "string", minimum: 2 },
    },
    highNumber: {
      code: "too_big",
      message: "Too big: expected number to be <=10",
      params: { origin: "number", maximum: 10 },
    },
    manyItems: {
      code: "too_big",
      message: "Too big: expected array to have <=5 items",
      params: { origin: "array", maximum: 5 },
    },
    notAnInt: {
      code: "invalid_type",
      message: "Invalid input: expected int, received number",
      params: { expected: "int" },
    },
    ageOrder: {
      code: "custom",
      message: "ageRangeMin must not exceed ageRangeMax",
      params: { rule: "ageRangeOrder" },
    },
    birthYearAdult: {
      code: "custom",
      message: "birthYear must be at least 18 years ago",
      params: { rule: "birthYearAdult" },
    },
    unknownRule: { code: "custom", message: "some rule", params: { rule: "noSuchRule" } },
    unknownCode: { code: "some_future_zod_code", message: "who knows" },
  } as const;

  it("translates the common issue shapes into Dutch", async () => {
    await i18n.changeLanguage("nl");
    expect(fieldIssueMessage(ISSUES.email, t)).toBe("Vul een geldig e-mailadres in.");
    expect(fieldIssueMessage(ISSUES.shortCity, t)).toBe("Moest minstens 2 tekens bevatten.");
    expect(fieldIssueMessage(ISSUES.highNumber, t)).toBe("Mag maximaal 10 zijn.");
    expect(fieldIssueMessage(ISSUES.manyItems, t)).toBe("Maximaal 5 items toegestaan.");
    expect(fieldIssueMessage(ISSUES.notAnInt, t)).toBe("Vul een geldig getal in.");
    expect(fieldIssueMessage(ISSUES.ageOrder, t)).toBe(
      "De minimumleeftijd mag niet hoger zijn dan de maximumleeftijd.",
    );
    expect(fieldIssueMessage(ISSUES.birthYearAdult, t)).toBe(
      "Voer een geboortejaar in dat minstens 18 jaar geleden ligt.",
    );
  });

  it("translates the common issue shapes into French", async () => {
    await i18n.changeLanguage("fr");
    expect(fieldIssueMessage(ISSUES.email, t)).toBe("Saisis une adresse e-mail valide.");
    expect(fieldIssueMessage(ISSUES.shortCity, t)).toBe("Doit contenir au moins 2 caractères.");
    expect(fieldIssueMessage(ISSUES.highNumber, t)).toBe("Doit être d'au plus 10.");
    expect(fieldIssueMessage(ISSUES.manyItems, t)).toBe("5 éléments au maximum.");
    expect(fieldIssueMessage(ISSUES.notAnInt, t)).toBe("Saisis un nombre valide.");
    expect(fieldIssueMessage(ISSUES.ageOrder, t)).toBe(
      "L'âge minimum ne doit pas dépasser l'âge maximum.",
    );
    expect(fieldIssueMessage(ISSUES.birthYearAdult, t)).toBe(
      "Indique une année de naissance remontant à au moins 18 ans.",
    );
  });

  it("translates the common issue shapes into English", async () => {
    await i18n.changeLanguage("en");
    expect(fieldIssueMessage(ISSUES.email, t)).toBe("Enter a valid email address.");
    expect(fieldIssueMessage(ISSUES.shortCity, t)).toBe("Must be at least 2 characters.");
    expect(fieldIssueMessage(ISSUES.highNumber, t)).toBe("Must be at most 10.");
    expect(fieldIssueMessage(ISSUES.manyItems, t)).toBe("At most 5 items.");
    expect(fieldIssueMessage(ISSUES.notAnInt, t)).toBe("Enter a valid number.");
    expect(fieldIssueMessage(ISSUES.ageOrder, t)).toBe(
      "The minimum age must not exceed the maximum age.",
    );
    expect(fieldIssueMessage(ISSUES.birthYearAdult, t)).toBe(
      "Enter a birth year from at least 18 years ago.",
    );
  });

  it("never renders raw server text: unknown rules/codes stay localized", async () => {
    await i18n.changeLanguage("nl");
    expect(fieldIssueMessage(ISSUES.unknownRule, t)).toBe("Dit veld is niet geldig.");
    expect(fieldIssueMessage(ISSUES.unknownCode, t)).toBe("Dit veld is niet geldig.");
    // The English fallback messages must never leak into a Dutch sentence.
    for (const issue of Object.values(ISSUES)) {
      const nl = fieldIssueMessage(issue, t);
      expect(nl).not.toContain("Invalid");
      expect(nl).not.toContain("expected");
      expect(nl).not.toContain("must not exceed");
    }
    await i18n.changeLanguage("fr");
    for (const issue of Object.values(ISSUES)) {
      expect(fieldIssueMessage(issue, t)).not.toContain("Invalid");
    }
  });
});

// --- Forms show accessible, localized feedback (no raw server text) --------

describe("IntakeForm validation feedback", () => {
  function renderIntake() {
    return withProviders(<IntakeForm locale="nl" />);
  }

  /**
   * Submit the form the way a browser does on button click: happy-dom's
   * click→submit handoff is unreliable after React re-renders, while the
   * form's `submit` event (what the browser fires) is exact.
   */
  function submitIntakeForm(container: HTMLElement) {
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
  }

  it("shows the localized email error in Dutch, wired accessibly", async () => {
    stubFetchReturning(400, EMAIL_ENVELOPE);
    await i18n.changeLanguage("nl");
    const { container } = renderIntake();

    // The submit button needs the 18+ attestation checked first.
    fireEvent.click(screen.getByRole("checkbox"));
    submitIntakeForm(container);

    expect(await screen.findByText("Vul een geldig e-mailadres in.")).toBeDefined();
    const email = document.getElementById("intake-email") as HTMLInputElement;
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe("intake-email-error");
    // No raw English/server schema text anywhere (audit F3).
    expect(container.textContent).not.toContain("Invalid email");
    expect(container.textContent).not.toContain("validation_failed");
  });

  it("shows the localized email error in French", async () => {
    stubFetchReturning(400, EMAIL_ENVELOPE);
    await i18n.changeLanguage("fr");
    const { container } = renderIntake();

    fireEvent.click(screen.getByRole("checkbox"));
    submitIntakeForm(container);

    expect(await screen.findByText("Saisis une adresse e-mail valide.")).toBeDefined();
    expect(container.textContent).not.toContain("Invalid email");
  });
});

describe("DealbreakersSection validation feedback", () => {
  it("surfaces a localized server error under the control (Dutch)", async () => {
    stubProfilePut(CHILDREN_ENVELOPE);
    await i18n.changeLanguage("nl");
    const { container } = withProviders(<DealbreakersSection profile={PROFILE} />);

    const children = document.getElementById("bower-children") as HTMLSelectElement;
    fireEvent.change(children, { target: { value: "want" } });
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));

    expect(await screen.findByText("Deze keuze is niet geldig.")).toBeDefined();
    expect(children.getAttribute("aria-invalid")).toBe("true");
    expect(container.textContent).not.toContain("Invalid option");
    expect(container.textContent).not.toContain("validation_failed");
  });
});

describe("QuestionnaireSection validation feedback", () => {
  it("shows the localized error for the pathless values rule (Dutch)", async () => {
    stubProfilePut(VALUES_ENVELOPE);
    await i18n.changeLanguage("nl");
    const { container } = withProviders(<QuestionnaireSection profile={PROFILE} />);

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));

    expect(await screen.findByText("Kies elke waarde maar één keer.")).toBeDefined();
    expect(container.textContent).not.toContain("Values must be unique");
  });
});

// --- Localized error boundary ----------------------------------------------

describe("ErrorBoundary localization", () => {
  it("renders the generic boundary in the URL's locale", () => {
    // No locale segment in the URL → the Dutch default.
    setUrl("/");
    render(
      <MemoryRouter>
        <ErrorBoundary error={new Error("boom")} params={{ lang: "nl" }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Er ging iets mis" })).toBeDefined();
    expect(screen.getByText("Probeer het later opnieuw.")).toBeDefined();
  });

  it("renders the 404 boundary in French with a home link", () => {
    setUrl("/fr/verdwenen-pagina");
    const notFound = { status: 404, statusText: "Not Found", internal: false, data: null };
    render(
      <MemoryRouter initialEntries={["/fr/verdwenen-pagina"]}>
        <ErrorBoundary error={notFound} params={{ lang: "fr" }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Page introuvable" })).toBeDefined();
    expect(screen.getByText("Cette page n'existe (pas encore).")).toBeDefined();
    const home = screen.getByRole("link", { name: "Retour à l'accueil" });
    expect(home.getAttribute("href")).toBe("/fr");
  });
});
