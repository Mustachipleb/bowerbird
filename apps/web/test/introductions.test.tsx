import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type { DailySet, IntroductionCandidate, Match } from "@bowerbird/contracts";

import axe from "axe-core";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import IntroductionsPage from "~/routes/$lang.introductions";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A rich, fully-declared candidate (why-bullet fodder). */
const CANDIDATE_1: IntroductionCandidate = {
  userId: "11111111-1111-4111-8111-111111111111",
  gender: "woman",
  pronouns: "she/her",
  birthYear: 1990,
  city: "Gent",
  bio: "Test bio one",
  languages: ["nl"],
  photoIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
};

/** The minimum: everything undeclared — the card must still render cleanly. */
const CANDIDATE_2: IntroductionCandidate = {
  userId: "22222222-2222-4222-8222-222222222222",
  gender: null,
  pronouns: null,
  birthYear: null,
  city: null,
  bio: null,
  languages: [],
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
  introductions: [
    {
      candidate: CANDIDATE_1,
      why: [
        { key: "sharedIntent", params: { intent: "relationship" } },
        { key: "sharedValues", params: { values: ["honesty", "humor"] } },
        { key: "sharedLanguage", params: { language: "nl" } },
        { key: "sameCity", params: { city: "Gent" } },
      ],
    },
    {
      candidate: CANDIDATE_2,
      why: [{ key: "elsewhereInBelgium" }],
    },
  ],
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
 * A fetch stub that speaks the matching endpoints. `postStatus` lets tests
 * exercise the one-per-day conflict (409); after a successful POST the stub
 * flips `outgoingInterestUsed` so the refetch shows the spent state.
 */
function stubIntroductionsApi(
  options: {
    session?: typeof SESSION | null;
    set?: DailySet;
    matches?: Match[];
    postStatus?: number;
  } = {},
) {
  const posts: Record<string, unknown>[] = [];
  let set = options.set ?? DAILY_SET;

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/auth/session") {
      return options.session === null
        ? jsonResponse({ code: "unauthorized" }, 401)
        : jsonResponse(options.session ?? SESSION);
    }
    if (url === "/api/me/introductions/today") {
      return jsonResponse(set);
    }
    if (url === "/api/me/interests" && method === "POST") {
      posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (options.postStatus !== undefined && options.postStatus !== 201) {
        return jsonResponse({ code: "conflict", message: "no" }, options.postStatus);
      }
      // The real API accepts and nothing more; the UI refetches the truth.
      set = { ...set, outgoingInterestUsed: true };
      return jsonResponse({ accepted: true }, 201);
    }
    if (url === "/api/me/matches") {
      return jsonResponse({ matches: options.matches ?? [] });
    }
    if (/^\/api\/photos\/[^/]+$/.test(url)) {
      return new Response("jpeg-bytes", { headers: { "Content-Type": "image/jpeg" } });
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { posts, fetchMock };
}

function renderAt(path: string, ui: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={createQueryClient()}>
        <Routes>
          <Route path="/:lang/introductions" element={ui} />
          <Route path="/:lang/join" element={<p>join-page-marker</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("IntroductionsPage (route)", () => {
  it("redirects to the join page without a session", async () => {
    stubIntroductionsApi({ session: null });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);
    expect(await screen.findByText("join-page-marker")).toBeDefined();
  });

  it("renders today's set with facts, why bullets and one yes per card (nl)", async () => {
    stubIntroductionsApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    expect(
      await screen.findByRole("heading", { name: "Voorstellingen van vandaag" }),
    ).toBeDefined();

    // Card 1: the declared facts + the localized why bullets — concrete
    // declarations only, never a score (spec §4.3). (findBy: the header
    // renders in every state, so the first data-bearing element is awaited.)
    expect(await screen.findByText("Gent · 1990 · Nederlands")).toBeDefined();
    expect(screen.getByText("she/her")).toBeDefined();
    expect(screen.getByText("Test bio one")).toBeDefined();
    expect(screen.getByText("Jullie zoeken beiden: Een relatie")).toBeDefined();
    expect(screen.getByText("Jullie delen Eerlijkheid, Humor")).toBeDefined();
    expect(screen.getByText("Jullie spreken beiden Nederlands")).toBeDefined();
    expect(screen.getByText("Jullie zitten beiden in Gent")).toBeDefined();

    // Card 2: fully undeclared — the card still renders, with the location
    // bullet and no facts line.
    expect(
      screen.getByText("Jullie zitten allebei in België, maar op andere plekken"),
    ).toBeDefined();

    // One yes per card, named for its position (accessible, never a rank).
    const yesButtons = screen.getAllByRole("button", { name: /Ja zeggen tegen voorstelling/ });
    expect(yesButtons).toHaveLength(2);
    expect(yesButtons[0]?.getAttribute("aria-label")).toBe("Ja zeggen tegen voorstelling 1 van 2");
    expect(yesButtons[1]?.getAttribute("aria-label")).toBe("Ja zeggen tegen voorstelling 2 van 2");

    // The photo travels through the authenticated route.
    const photo = screen.getByAltText("Foto van een lid") as HTMLImageElement;
    expect(photo.getAttribute("src")).toBe("/api/photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  });

  it("renders no raw i18n keys anywhere on the page", async () => {
    stubIntroductionsApi();
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/introductions", <IntroductionsPage />);
    // Wait for the data-bearing card, not just the header (which renders in
    // every state) — otherwise the scan could pass before the cards exist.
    expect(
      await screen.findByText("Jullie zitten allebei in België, maar op andere plekken"),
    ).toBeDefined();
    const rawKeys = [...container.querySelectorAll("button, h1, h2, p, li, article")]
      .map((el) => el.textContent ?? "")
      .filter((text) => /(^|\s)introductions\.[a-z]/.test(text));
    expect(rawKeys).toEqual([]);
  });

  it("sends the day's single yes, then shows the spent state (one per day)", async () => {
    const api = stubIntroductionsApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Ja zeggen tegen voorstelling 1 van 2" }),
    );
    await waitFor(() => expect(api.posts).toHaveLength(1));
    expect(api.posts[0]).toEqual({ toUserId: CANDIDATE_1.userId });

    // The refetch shows the spent state: banner + every card disabled —
    // neutral copy, no FOMO, nothing suggests something went wrong.
    expect(await screen.findByText(/Je ja voor vandaag is op/)).toBeDefined();
    for (const button of screen.getAllByRole("button", { name: /Ja zeggen tegen voorstelling/ })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }

    // Closing the notebook (P6-5): the deliberate end-of-day page — calm
    // copy above a quiet rule, no "come back tomorrow", no streak, no
    // nagging.
    expect(
      screen.getByText(
        "Dat is iedereen voor vandaag. Het notitieboek is dicht, en er wacht niets op je.",
      ),
    ).toBeDefined();
    const closing = screen.getByText("Dat is iedereen voor vandaag. Het notitieboek is dicht, en er wacht niets op je.")
      .closest("aside");
    expect(closing).not.toBeNull();
    expect(closing?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("surfaces a refused yes without blaming anyone", async () => {
    stubIntroductionsApi({ postStatus: 409 });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Ja zeggen tegen voorstelling 1 van 2" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Ja zeggen lukte niet. Probeer het later opnieuw.");
  });

  it("shows the pending interest with its expiry date", async () => {
    stubIntroductionsApi({
      set: { ...DAILY_SET, pendingInterest: { expiresAt: "2027-01-03T00:00:00.000Z" } },
    });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    const pending = await screen.findByText(/Je hebt ja gezegd/);
    expect(pending.textContent).toContain(
      new Date("2027-01-03T00:00:00.000Z").toLocaleDateString("nl"),
    );
  });

  it("shows the neutral closure when a round ended without a match", async () => {
    stubIntroductionsApi({ set: { ...DAILY_SET, closure: { outcome: "closed", matchId: null } } });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    // Neutral copy — no counterpart, no reason, no blame (spec §4.3).
    expect(
      await screen.findByText(
        "Deze ronde werd geen match. Dat hoort erbij — er wordt aan niemand iets onthuld.",
      ),
    ).toBeDefined();
  });

  it("shows the matched state: closure, match list, and no more yes on that card", async () => {
    const match: Match = {
      id: "33333333-3333-4333-8333-333333333333",
      status: "active",
      matchedAt: "2026-12-27T09:00:00.000Z",
      withUser: CANDIDATE_1,
    };
    stubIntroductionsApi({
      set: { ...DAILY_SET, closure: { outcome: "matched", matchId: match.id } },
      matches: [match],
    });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    expect(
      await screen.findByText("Jullie hebben beide ja gezegd — een match. Ze staan hieronder."),
    ).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Jouw matches" })).toBeDefined();
    // The matched candidate's card keeps its facts but offers no yes.
    expect(await screen.findByText("Jullie hebben een match")).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Ja zeggen tegen voorstelling 1 van 2" }),
    ).toBeNull();
    // The other candidate still has its yes.
    expect(
      screen.getByRole("button", { name: "Ja zeggen tegen voorstelling 2 van 2" }),
    ).toBeDefined();
  });

  it("handles an empty pool kindly — nobody new, no FOMO", async () => {
    stubIntroductionsApi({ set: { ...DAILY_SET, introductions: [] } });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    expect(await screen.findByText(/Vandaag is er niemand nieuws/)).toBeDefined();
    expect(screen.queryAllByRole("button", { name: /Ja zeggen/ })).toHaveLength(0);
  });

  it("shows the calm resting line while the member rests — no cards, no FOMO", async () => {
    stubIntroductionsApi({ set: { ...DAILY_SET, introductions: [], resting: true } });
    await i18n.changeLanguage("nl");
    renderAt("/nl/introductions", <IntroductionsPage />);

    expect(await screen.findByText(/Je rust even/)).toBeDefined();
    // The composed empty day's copy does not appear — resting is a state,
    // not a problem to fix; and no card, no interest button.
    expect(screen.queryByText(/Vandaag is er niemand nieuws/)).toBeNull();
    expect(screen.queryAllByRole("button", { name: /Ja zeggen/ })).toHaveLength(0);
  });

  it("renders the fr surface (formal vous)", async () => {
    stubIntroductionsApi();
    await i18n.changeLanguage("fr");
    renderAt("/fr/introductions", <IntroductionsPage />);

    expect(await screen.findByRole("heading", { name: "Les présentations du jour" })).toBeDefined();
    expect(
      await screen.findByRole("button", { name: /Dire oui à la présentation 1 sur 2/ }),
    ).toBeDefined();
    expect(screen.getByText("Vous êtes tous les deux en Belgique, mais ailleurs")).toBeDefined();
  });
});

describe("accessibility (axe — zero serious/critical violations)", () => {
  /**
   * Component-level axe over the settled daily set (the e2e suite runs the
   * real-browser gate; this catches regressions in the markup itself — TODO
   * P1-4 acceptance: component tests + accessibility checks).
   */
  it("the rendered daily set has no serious/critical violations", async () => {
    stubIntroductionsApi({
      set: {
        ...DAILY_SET,
        closure: { outcome: "matched", matchId: "33333333-3333-4333-8333-333333333333" },
      },
      matches: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          status: "active",
          matchedAt: "2026-12-27T09:00:00.000Z",
          withUser: CANDIDATE_1,
        },
      ],
    });
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/introductions", <IntroductionsPage />);
    await screen.findByRole("heading", { name: "Voorstellingen van vandaag" });
    // Let every query settle (the match list is its own query) so axe runs
    // on the full page, not a half-rendered one.
    await screen.findByText(/Jullie hebben beide ja gezegd/);
    await screen.findByRole("heading", { name: "Jouw matches" });

    const result = await axe.run(container);
    const blocking = result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    if (result.violations.length > 0) {
      console.warn(
        `[axe] introductions: ${result.violations.length} violation(s): ` +
          result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
      );
    }
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))).toEqual(
      [],
    );
  });
});
