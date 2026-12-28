import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type { DailySet, IntroductionCandidate, ReportList } from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import { SafetyMenu } from "~/components/SafetyMenu";
import IntroductionsPage from "~/routes/$lang.introductions";
import AccountPage from "~/routes/$lang.account";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A rich, fully-declared candidate (introduction-card fodder). */
const CANDIDATE: IntroductionCandidate = {
  userId: "11111111-1111-4111-8111-111111111111",
  gender: "woman",
  pronouns: "she/her",
  birthYear: 1990,
  city: "Gent",
  bio: "Test bio",
  languages: ["nl"],
  photoIds: [],
};

const SESSION = {
  id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

const DAILY_SET: DailySet = {
  date: "2026-12-27",
  introductions: [{ candidate: CANDIDATE, why: [{ key: "elsewhereInBelgium" }] }],
  outgoingInterestUsed: false,
  pendingInterest: null,
  closure: null,
  resting: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub for the safety tests: session + the endpoints the pages
 * under test touch. Records the block/report bodies for assertions.
 */
function stubSafetyApi(
  options: {
    reports?: ReportList;
    reportStatus?: number;
    blockStatus?: number;
  } = {},
) {
  const blocks: Record<string, unknown>[] = [];
  const reports: Record<string, unknown>[] = [];
  let currentSet = DAILY_SET;

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/auth/session") return jsonResponse(SESSION);
    if (url === "/api/me/introductions/today") return jsonResponse(currentSet);
    if (url === "/api/me/matches") return jsonResponse({ matches: [] });
    if (url === "/api/me/conversations") return jsonResponse({ conversations: [] });
    if (url === "/api/me/blocks" && method === "POST") {
      blocks.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (options.blockStatus !== undefined) {
        return jsonResponse({ code: "conflict", message: "no" }, options.blockStatus);
      }
      // The block hides the candidate: the refetched set no longer carries her.
      currentSet = { ...currentSet, introductions: [] };
      return new Response("", { status: 204 });
    }
    if (url === "/api/me/reports" && method === "POST") {
      reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (options.reportStatus !== undefined && options.reportStatus !== 201) {
        return jsonResponse(
          options.reportStatus === 429
            ? { code: "rate_limited", message: "slow down" }
            : { code: "not_found", message: "no" },
          options.reportStatus,
        );
      }
      return jsonResponse(
        {
          id: "33333333-3333-4333-8333-333333333333",
          category: "harassment",
          status: "pending",
          createdAt: "2026-12-27T10:00:00.000Z",
          resolution: null,
          statementOfReason: null,
          appealStatus: "none",
        },
        201,
      );
    }
    if (url === "/api/me/reports" && method === "GET") {
      return jsonResponse(options.reports ?? { reports: [] });
    }
    if (url === "/api/me/moderation-notices") return jsonResponse({ notices: [] });
    if (url === "/api/me/appeals" && method === "GET") return jsonResponse({ appeals: [] });
    if (url === "/api/me/appeals" && method === "POST") {
      return jsonResponse(
        {
          id: "44444444-4444-4444-8444-444444444444",
          kind: "complaint",
          reportId: null,
          status: "submitted",
          details: JSON.parse(String(init?.body)).details,
          createdAt: "2026-12-27T10:00:00.000Z",
          reviewedAt: null,
          resolution: null,
          statementOfReason: null,
        },
        201,
      );
    }
    if (url === "/api/auth/passkeys") return jsonResponse({ passkeys: [] });
    if (url === "/api/invites/balance") {
      return jsonResponse({ used: 0, budget: 3, invitePaused: false });
    }
    if (url === "/api/me/profile") return jsonResponse(null);
    if (url === "/api/me/photos") return jsonResponse([]);
    if (url === "/api/me/notification-preferences")
      return jsonResponse({ newMatch: false, newMessage: false });
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { blocks, reports };
}

describe("SafetyMenu (block + report)", () => {
  async function renderMenu(onBlocked = vi.fn()) {
    await i18n.changeLanguage("nl");
    const result = render(
      <QueryClientProvider client={createQueryClient()}>
        <SafetyMenu userId={CANDIDATE.userId} onBlocked={onBlocked} />
      </QueryClientProvider>,
    );
    return { ...result, onBlocked };
  }

  it("blocks only after an explicit inline confirmation (no stray taps)", async () => {
    const api = stubSafetyApi();
    const { onBlocked } = await renderMenu();

    // Open the quiet disclosure, then start the block.
    fireEvent.click(screen.getByText("Veiligheid & melding"));
    fireEvent.click(screen.getByRole("button", { name: "Dit lid blokkeren" }));

    // The confirmation explains the model: bilateral hiding, neutral close,
    // the block is never revealed.
    expect(screen.getByText(/Jullie worden elkaar nooit meer voorgesteld/)).toBeDefined();
    expect(screen.getByText(/het lid krijgt nooit te horen dat het geblokkeerd is/)).toBeDefined();

    // "Back" cancels — nothing sent.
    fireEvent.click(screen.getByRole("button", { name: "Terug" }));
    expect(api.blocks).toHaveLength(0);

    // Confirming sends the block; the neutral done state shows and the
    // page callback fires (the introductions refetch).
    fireEvent.click(screen.getByRole("button", { name: "Dit lid blokkeren" }));
    fireEvent.click(screen.getByRole("button", { name: "Ja, blokkeren" }));
    await waitFor(() => expect(api.blocks).toEqual([{ userId: CANDIDATE.userId }]));
    expect(await screen.findByText(/Je hebt dit lid geblokkeerd/)).toBeDefined();
    expect(onBlocked).toHaveBeenCalled();
  });

  it("files a report with the chosen category and optional details", async () => {
    const api = stubSafetyApi();
    await renderMenu();

    fireEvent.click(screen.getByText("Veiligheid & melding"));
    fireEvent.change(screen.getByLabelText("Waar gaat deze melding over?"), {
      target: { value: "spam_or_scam" },
    });
    fireEvent.change(screen.getByLabelText("Meer details (optioneel)"), {
      target: { value: "Verdachte links." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Melding versturen" }));

    await waitFor(() => expect(api.reports).toHaveLength(1));
    expect(api.reports[0]).toEqual({
      targetType: "user",
      targetUserId: CANDIDATE.userId,
      category: "spam_or_scam",
      details: "Verdachte links.",
    });
    // The confirmation is calm and states the privacy model.
    expect(await screen.findByText(/Een moderator bekijkt ze/)).toBeDefined();
    expect(screen.getByText(/hoort nooit wie er gemeld heeft/)).toBeDefined();
  });

  it("omits empty details and surfaces the rate-limit copy on 429", async () => {
    const api = stubSafetyApi({ reportStatus: 429 });
    await renderMenu();

    fireEvent.click(screen.getByText("Veiligheid & melding"));
    fireEvent.click(screen.getByRole("button", { name: "Melding versturen" }));

    await waitFor(() => expect(api.reports).toHaveLength(1));
    // No details key at all when the field is empty (the wire shape).
    expect("details" in (api.reports[0] as object)).toBe(false);
    expect(
      await screen.findByText(
        "Je hebt onlangs meerdere meldingen verstuurd. Probeer het later opnieuw.",
      ),
    ).toBeDefined();
  });

  it("surfaces a generic block error without leaking anything", async () => {
    stubSafetyApi({ blockStatus: 500 });
    await renderMenu();

    fireEvent.click(screen.getByText("Veiligheid & melding"));
    fireEvent.click(screen.getByRole("button", { name: "Dit lid blokkeren" }));
    fireEvent.click(screen.getByRole("button", { name: "Ja, blokkeren" }));

    expect(
      await screen.findByText("Blokkeren lukte niet. Probeer het later opnieuw."),
    ).toBeDefined();
  });

  it("renders the fr surface (formal vous)", async () => {
    stubSafetyApi();
    await i18n.changeLanguage("fr");
    render(
      <QueryClientProvider client={createQueryClient()}>
        <SafetyMenu userId={CANDIDATE.userId} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByText("Sécurité et signalement"));
    expect(screen.getByRole("button", { name: "Bloquer ce membre" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Bloquer ce membre" }));
    expect(screen.getByText(/Vous ne serez jamais présentés l'un à l'autre/)).toBeDefined();
  });
});

describe("IntroductionCard safety controls (route)", () => {
  it("offers block + report behind a quiet disclosure on the card", async () => {
    stubSafetyApi();
    await i18n.changeLanguage("nl");
    render(
      <MemoryRouter initialEntries={["/nl/introductions"]}>
        <QueryClientProvider client={createQueryClient()}>
          <Routes>
            <Route path="/nl/introductions" element={<IntroductionsPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("Jullie zitten allebei in België, maar op andere plekken"),
    ).toBeDefined();
    // The card's only pushed action is still the yes; safety is a disclosure.
    expect(screen.getByText("Veiligheid & melding")).toBeDefined();
    fireEvent.click(screen.getByText("Veiligheid & melding"));
    expect(screen.getByRole("button", { name: "Dit lid blokkeren" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Melding versturen" })).toBeDefined();
  });
});

describe("TrustSection (account page)", () => {
  const REPORTS: ReportList = {
    reports: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        category: "harassment",
        status: "resolved",
        createdAt: "2026-12-20T10:00:00.000Z",
        resolution: "warning",
        statementOfReason: "We hebben het lid gewaarschuwd over zijn berichten.",
        appealStatus: "none",
      },
    ],
  };

  function renderAccount() {
    return render(
      <MemoryRouter initialEntries={["/nl/account"]}>
        <QueryClientProvider client={createQueryClient()}>
          <Routes>
            <Route path="/nl/account" element={<AccountPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );
  }

  it("lists only the member's own reports with status + statement of reason", async () => {
    stubSafetyApi({ reports: REPORTS });
    await i18n.changeLanguage("nl");
    renderAccount();

    expect(await screen.findByText("Veiligheid & meldingen")).toBeDefined();
    const section = await screen.findByRole("region", { name: "Veiligheid & meldingen" });
    // Category + date, status + resolution, and the DSA Art. 17 statement.
    expect(await within(section).findByText(/Intimidatie/)).toBeDefined();
    expect(await within(section).findByText(/Beoordeeld/)).toBeDefined();
    expect(within(section).getByText(/Het lid gewaarschuwd/)).toBeDefined();
    expect(
      within(section).getByText(/We hebben het lid gewaarschuwd over zijn berichten/),
    ).toBeDefined();
    // The intro states the model: internal, never public counts.
    expect(screen.getByText(/het gemelde lid ziet ze nooit/)).toBeDefined();
  });

  it("shows the empty state kindly when there are no reports", async () => {
    stubSafetyApi();
    await i18n.changeLanguage("nl");
    renderAccount();

    expect(await screen.findByText("Je hebt nog geen meldingen verstuurd.")).toBeDefined();
  });
});
