import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Profile, SessionResponse } from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { clearUserScopedQueries, createQueryClient } from "~/lib/session";
import AccountPage from "~/routes/$lang.account";
import BowerPage from "~/routes/$lang.bower";
import JoinPage from "~/routes/$lang.join";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // The passkey test stubs these WebAuthn globals; keep them off the real
  // happy-dom surface for other tests in this file.
  const g = globalThis as Record<string, unknown>;
  delete g.PublicKeyCredential;
  delete g.AuthenticatorAssertionResponse;
});

const SESSION: SessionResponse = {
  id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

const OTHER_SESSION: SessionResponse = {
  ...SESSION,
  id: "7c2e9d41-1234-4abc-8def-0123456789ab",
  email: "andere@bowerbird.test",
};

/** An empty profile the contracts' profileSchema accepts. */
const PROFILE: Profile = {
  userId: SESSION.id,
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

const BALANCE = { available: 1, cap: 5, perMonth: 2, issued: 0, paused: false };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Seed the cache the way a real session would leave it: the shared session
 * plus one user-scoped entry per query family the app has today (and one
 * future key to prove the predicate is not hardcoded to the current set).
 */
function seedUserScopedCache(client: QueryClient): void {
  client.setQueryData(["session"], SESSION);
  client.setQueryData(["profile"], PROFILE);
  client.setQueryData(["photos"], []);
  client.setQueryData(["passkeys"], { passkeys: [] });
  client.setQueryData(["invite-balance"], BALANCE);
  client.setQueryData(["matching", "candidates"], []);
  client.setQueryData(["notification-preferences"], { newMatch: false, newMessage: false, quietHoursEnabled: false });
}

/** Cache query keys, as the F5 leak would show them. */
function cachedKeys(client: QueryClient) {
  return client
    .getQueryCache()
    .getAll()
    .map((query) => query.queryKey);
}

// --- clearUserScopedQueries: the pure cache rule ----------------------------

describe("clearUserScopedQueries (audit F5)", () => {
  it("drops every non-session query — including future key families — and keeps the session", () => {
    const client = createQueryClient();
    seedUserScopedCache(client);

    clearUserScopedQueries(client);

    expect(cachedKeys(client)).toEqual([["session"]]);
    expect(client.getQueryData(["session"])).toEqual(SESSION);
  });

  it("leaves an empty-ish cache alone", () => {
    const client = createQueryClient();
    clearUserScopedQueries(client);
    expect(cachedKeys(client)).toEqual([]);
  });
});

// --- AccountPage: sign-out wipes the member's data --------------------------

describe("AccountPage logout (audit F5)", () => {
  it("clears the user-scoped cache, nulls the session, and lands on the home page", async () => {
    await i18n.changeLanguage("nl");
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/auth/session") return jsonResponse(SESSION);
      if (url === "/api/auth/logout" && method === "POST") return new Response("", { status: 204 });
      if (url === "/api/auth/passkeys") return jsonResponse({ passkeys: [] });
      if (url === "/api/invites/balance") return jsonResponse(BALANCE);
      if (url === "/api/me/profile") return jsonResponse(PROFILE);
      if (url === "/api/me/photos") return jsonResponse([]);
      if (url === "/api/me/notification-preferences")
        return jsonResponse({ newMatch: false, newMessage: false, quietHoursEnabled: false });
      if (url === "/api/me/reports") return jsonResponse({ reports: [] });
      if (url === "/api/me/moderation-notices") return jsonResponse({ notices: [] });
      if (url === "/api/me/appeals") return jsonResponse({ appeals: [] });
      throw new Error(`unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = createQueryClient();
    seedUserScopedCache(client);

    render(
      <MemoryRouter initialEntries={["/nl/account"]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/nl/account" element={<AccountPage />} />
            <Route path="/nl" element={<p>landing-page-marker</p>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    // Signed in: the account page shows the member. Heading-scoped: the
    // member shell's nav also carries the "Je account" label (design.md §4).
    expect(await screen.findByRole("heading", { name: "Je account" })).toBeDefined();
    expect(screen.getByText(SESSION.email)).toBeDefined();
    // Let every section query SETTLE (the trust section fetches the
    // member's reports, notices and appeals) — an in-flight fetch resolving
    // after the cache clear would re-add its entry and race the assertion
    // below. Idle fetchStatus on every user query means every response has
    // landed; after that the clear is final.
    await waitFor(() => {
      const entries = client
        .getQueryCache()
        .getAll()
        .filter((query) => query.queryKey[0] !== "session");
      expect(entries.length).toBeGreaterThan(0);
      for (const query of entries) {
        expect(query.state.fetchStatus).toBe("idle");
      }
    });

    fireEvent.click(screen.getByRole("button", { name: "Uitloggen" }));

    // The navigation completes and the session query says signed-out…
    expect(await screen.findByText("landing-page-marker")).toBeDefined();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input) === "/api/auth/logout" && (init as RequestInit).method === "POST",
        ),
      ).toBe(true),
    );

    // …and the previous member's profile/photos/passkeys/invite data is gone
    // from the cache — the next member who signs in on this tab can never be
    // served it from cache (audit F5).
    expect(cachedKeys(client)).toEqual([["session"]]);
    expect(client.getQueryData(["session"])).toBeNull();
  });
});

// --- BowerPage: a failed session check is an error, not a redirect ----------

describe("BowerPage session guard (audit F5/F3)", () => {
  it("shows a localized error with retry when the session check fails — no redirect, recovers on retry", async () => {
    await i18n.changeLanguage("nl");

    // Mode starts broken (transport failure) and flips to working for the
    // retry, proving the member is not bounced to /join on a network blip.
    let broken = true;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/auth/session") {
        if (broken) throw new TypeError("Failed to fetch");
        return jsonResponse(SESSION);
      }
      if (url === "/api/me/profile") return jsonResponse(PROFILE);
      if (url === "/api/me/photos") return jsonResponse([]);
      throw new Error(`unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/nl/bower"]}>
        <QueryClientProvider client={createQueryClient()}>
          <Routes>
            <Route path="/nl/bower" element={<BowerPage />} />
            <Route path="/nl/join" element={<p>join-page-marker</p>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    // The localized failure is shown — in Dutch, not as a raw error…
    expect(await screen.findByText("Kon de sessiestatus niet controleren.")).toBeDefined();
    // …and the member is NOT redirected to the join page: the session may
    // well exist, we just couldn't ask.
    expect(screen.queryByText("join-page-marker")).toBeNull();

    // Retry once the network is back: the bower renders, no reload needed.
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Opnieuw proberen" }));
    expect(await screen.findByRole("heading", { name: "Identiteit" })).toBeDefined();
  });
});

// --- JoinPage: passkey sign-in is an identity change ------------------------

describe("JoinPage passkey sign-in (audit F5)", () => {
  /**
   * Minimal WebAuthn stand-ins: `assertionToPayload` instanceof-checks
   * `PublicKeyCredential` and `AuthenticatorAssertionResponse` (both DOM
   * globals happy-dom does not provide), then reads ArrayBuffer bytes off
   * the response. Plain classes satisfy both checks.
   */
  function stubAuthenticator(): void {
    class FakeAuthenticatorAssertionResponse {
      readonly authenticatorData = new ArrayBuffer(8);
      readonly clientDataJSON = new ArrayBuffer(8);
      readonly signature = new ArrayBuffer(8);
      readonly userHandle: ArrayBuffer | null = null;
    }
    class FakePublicKeyCredential {
      readonly id = "credential-1";
      readonly rawId = new ArrayBuffer(8);
      readonly type = "public-key";
      readonly response = new FakeAuthenticatorAssertionResponse();
    }
    const g = globalThis as Record<string, unknown>;
    g.PublicKeyCredential = FakePublicKeyCredential;
    g.AuthenticatorAssertionResponse = FakeAuthenticatorAssertionResponse;

    const credential = new FakePublicKeyCredential();
    Object.defineProperty(navigator, "credentials", {
      value: { get: async () => credential },
      configurable: true,
    });
  }

  it("clears the previous member's cached data when the identity changes", async () => {
    await i18n.changeLanguage("nl");
    stubAuthenticator();

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/auth/passkeys/login/options" && method === "POST") {
        return jsonResponse({ challengeId: "challenge-1", options: { challenge: "challenge123" } });
      }
      if (url === "/api/auth/passkeys/login/verify" && method === "POST") {
        return jsonResponse(OTHER_SESSION);
      }
      throw new Error(`unexpected fetch: ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    // The cache holds the previous member's data (F5's leak scenario).
    const client = createQueryClient();
    seedUserScopedCache(client);

    render(
      <MemoryRouter initialEntries={["/nl/join"]}>
        <QueryClientProvider client={client}>
          <Routes>
            <Route path="/nl/join" element={<JoinPage />} />
            <Route path="/nl" element={<p>landing-page-marker</p>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/e-mail/i), {
      target: { value: "andere@bowerbird.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in met passkey" }));

    // The new session is published and the old member's cache is gone —
    // the bower they land on can only show the new member's data.
    expect(await screen.findByText("landing-page-marker")).toBeDefined();
    await waitFor(() => expect(cachedKeys(client)).toEqual([["session"]]));
    expect(client.getQueryData(["session"])).toEqual(OTHER_SESSION);
  });
});
