import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import { RestingSection } from "~/components/RestingSection";

/**
 * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): the account card is
 * a pause control and nothing else — fixed periods, no dates on the card,
 * no countdown, no counters, always reversible. The copy rules are the
 * product rules, so they are asserted here too.
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub that speaks /api/me/resting. The PUT handler flips the
 * mutable state the way the real API does, so the mutation → invalidate →
 * refetch cycle renders the other half of the card.
 */
function stubRestingApi(initial: { resting: boolean; restingUntil: string | null }) {
  let state = initial;
  const puts: Record<string, unknown>[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/me/resting" && method === "GET") {
      return jsonResponse(state);
    }
    if (url === "/api/me/resting" && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      puts.push(body);
      state =
        body.action === "resume"
          ? { resting: false, restingUntil: null }
          : { resting: true, restingUntil: new Date(Date.now() + 7 * 86_400_000).toISOString() };
      return jsonResponse(state);
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { puts, fetchMock };
}

function renderSection() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RestingSection />
    </QueryClientProvider>,
  );
}

describe("RestingSection (account controls)", () => {
  it("offers three fixed periods — no dates, no countdown (nl)", async () => {
    const { puts } = stubRestingApi({ resting: false, restingUntil: null });
    await i18n.changeLanguage("nl");
    renderSection();

    expect(await screen.findByRole("heading", { name: "Rust" })).toBeDefined();
    // findBy: the card renders its heading immediately and loads the state
    // asynchronously — the copy lands a tick later.
    expect(await screen.findByText(/Neem een pauze/)).toBeDefined();
    // The on-card promise: nothing locked, nothing counting down.
    expect(await screen.findByText(/niets op slot/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Eén week" }));
    fireEvent.click(screen.getByRole("button", { name: "Eén maand" }));
    fireEvent.click(screen.getByRole("button", { name: "Drie maanden" }));
    // Three buttons, three PUTs — one per period, no date picker anywhere.
    await vi.waitFor(() => {
      expect(puts).toHaveLength(3);
    });
  });

  it("the open-ended pause asks its one question before starting (nl)", async () => {
    const { puts } = stubRestingApi({ resting: false, restingUntil: null });
    await i18n.changeLanguage("nl");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Zonder einddatum" }));

    // The question appears at the moment of choosing — and nothing has
    // started yet (no PUT until the member confirms).
    expect(await screen.findByText("Een pause zonder einddatum?")).toBeDefined();
    expect(puts).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Ik rust zonder einddatum" }));
    await vi.waitFor(() => {
      expect(puts).toEqual([{ action: "rest", duration: "indefinite" }]);
    });
    // The card flips to the calm line — an open-ended rest looks like any
    // other: no date, no countdown.
    expect(await screen.findByText(/Je rust even/)).toBeDefined();
  });

  it("the question's delete path leaves for the erasure section; cancel starts nothing", async () => {
    const { puts } = stubRestingApi({ resting: false, restingUntil: null });
    await i18n.changeLanguage("nl");
    renderSection();

    // Delete path: the panel closes (the erasure section lives on this
    // page) and no rest is started.
    fireEvent.click(await screen.findByRole("button", { name: "Zonder einddatum" }));
    fireEvent.click(screen.getByRole("button", { name: "Verwijder mijn account" }));
    expect(screen.queryByText("Een pause zonder einddatum?")).toBeNull();
    expect(puts).toHaveLength(0);

    // Cancel path: same — and the fixed-period controls are untouched.
    fireEvent.click(screen.getByRole("button", { name: "Zonder einddatum" }));
    fireEvent.click(screen.getByRole("button", { name: "Toch niet" }));
    expect(screen.queryByText("Een pause zonder einddatum?")).toBeNull();
    expect(puts).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Eén week" })).toBeDefined();
  });

  it("resting flips the card to the calm line and a single way back (nl)", async () => {
    stubRestingApi({ resting: false, restingUntil: null });
    await i18n.changeLanguage("nl");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Eén week" }));

    // The calm line replaces the controls — and no end date is shown.
    expect(await screen.findByText(/Je rust even/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Eén week" })).toBeNull();
    const resume = screen.getByRole("button", { name: "Ik ben weer terug" });
    expect(resume).toBeDefined();

    fireEvent.click(resume);
    // Back to the controls: the pause is always reversible.
    expect(await screen.findByRole("button", { name: "Eén maand" })).toBeDefined();
    expect(screen.queryByText(/Je rust even/)).toBeNull();
  });

  it("a member who is already resting sees only the calm line and the way back (en)", async () => {
    stubRestingApi({ resting: true, restingUntil: new Date().toISOString() });
    await i18n.changeLanguage("en");
    renderSection();

    expect(await screen.findByRole("heading", { name: "Rest" })).toBeDefined();
    // findBy: the calm line lands once the state query resolves.
    expect(await screen.findByText(/You are resting/)).toBeDefined();
    expect(await screen.findByRole("button", { name: "I'm back" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "One week" })).toBeNull();
  });

  it("the resume request is exactly the contract's resume action", async () => {
    const { puts } = stubRestingApi({ resting: true, restingUntil: new Date().toISOString() });
    await i18n.changeLanguage("en");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "I'm back" }));
    await vi.waitFor(() => {
      expect(puts).toEqual([{ action: "resume" }]);
    });
  });
});