import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import AccountPage from "~/routes/$lang.account";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SESSION = {
  id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

const EXPORT_BODY = {
  exportedAt: "2026-12-27T10:00:00.000Z",
  account: {
    id: SESSION.id,
    email: SESSION.email,
    locale: "nl",
    createdAt: "2026-01-01T00:00:00.000Z",
    restingUntil: null,
    restingIndefinitely: false,
  },
  profile: null,
  photos: [],
  passkeys: [],
  pushSubscriptions: [],
  invites: [],
  conversations: [],
  reports: [],
  notificationPreferences: { newMatch: false, newMessage: false, quietHoursEnabled: false },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub for the data-rights tests: session + the account-page
 * plumbing + the export/erase/exit-feedback endpoints. Records the calls
 * and the exit-feedback bodies.
 */
function stubDataRightsApi() {
  const calls: { method: string; url: string }[] = [];
  const feedbackBodies: unknown[] = [];

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url });

    if (url === "/api/auth/session") return jsonResponse(SESSION);
    if (url === "/api/me/resting") return jsonResponse({ resting: false, restingUntil: null });
    if (url === "/api/me/export" && method === "GET") return jsonResponse(EXPORT_BODY);
    if (url === "/api/me" && method === "DELETE") return new Response(null, { status: 204 });
    if (url === "/api/exit-feedback" && method === "POST") {
      feedbackBodies.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    }
    if (url === "/api/me/reports") return jsonResponse({ reports: [] });
    if (url === "/api/me/moderation-notices") return jsonResponse({ notices: [] });
    if (url === "/api/me/appeals") return jsonResponse({ appeals: [] });
    if (url === "/api/auth/passkeys") return jsonResponse({ passkeys: [] });
    if (url === "/api/invites/balance")
      return jsonResponse({ used: 0, budget: 3, invitePaused: false });
    if (url === "/api/me/profile") return jsonResponse(null);
    if (url === "/api/me/photos") return jsonResponse([]);
    if (url === "/api/me/notification-preferences")
      return jsonResponse({ newMatch: false, newMessage: false, quietHoursEnabled: false });
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, feedbackBodies };
}

function renderAccount() {
  return render(
    <MemoryRouter initialEntries={["/nl/account"]}>
      <QueryClientProvider client={createQueryClient()}>
        <Routes>
          <Route path="/:lang/account" element={<AccountPage />} />
          <Route path="/:lang" element={<p>landing-page-marker</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("DataSection (export + erasure)", () => {
  it("downloads the export as a JSON file", async () => {
    stubDataRightsApi();
    // happy-dom lacks the blob URL machinery — stub it and watch the click.
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:bowerbird");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await i18n.changeLanguage("nl");
    renderAccount();

    const button = await screen.findByRole("button", { name: "Download mijn data" });
    fireEvent.click(button);

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeSpy).toHaveBeenCalledWith("blob:bowerbird");
  });

  it("erases the account through the two-step confirmation and signs out", async () => {
    const api = stubDataRightsApi();
    await i18n.changeLanguage("nl");
    renderAccount();

    // Step 1: the erase button reveals the confirmation (no dark patterns —
    // the warning states the consequence, and cancel is right there).
    fireEvent.click(await screen.findByRole("button", { name: "Wis mijn account" }));
    expect(
      screen.getByText("Weet je het zeker? Dit kan niet ongedaan gemaakt worden."),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Annuleren" }));
    expect(api.calls.some((call) => call.method === "DELETE")).toBe(false);

    // Step 2: confirm for real — skipping the question stores nothing.
    fireEvent.click(screen.getByRole("button", { name: "Wis mijn account" }));
    fireEvent.click(screen.getByRole("button", { name: "Ja, wis alles" }));

    await waitFor(() =>
      expect(api.calls.some((call) => call.method === "DELETE" && call.url === "/api/me")).toBe(
        true,
      ),
    );
    expect(api.calls.some((call) => call.url === "/api/exit-feedback")).toBe(false);
    // The account is gone: the session is dropped and we land on the home page.
    expect(await screen.findByText("landing-page-marker")).toBeDefined();
  });

  it("offers the optional anonymous reasons and sends them with the deletion", async () => {
    const api = stubDataRightsApi();
    await i18n.changeLanguage("nl");
    renderAccount();

    fireEvent.click(await screen.findByRole("button", { name: "Wis mijn account" }));

    // The optional question: a closed set of reasons, multi-select chips.
    const found = await screen.findByRole("button", { name: "Iemand gevonden" });
    const noise = screen.getByRole("button", { name: "Te veel ruis" });
    expect(screen.getByRole("button", { name: "Ik zoek niet meer" })).toBeDefined();
    expect(found.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(found);
    fireEvent.click(noise);
    expect(found.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Ja, wis alles" }));

    // The reasons travel with the departure — anonymous keys, no free text.
    await waitFor(() =>
      expect(api.feedbackBodies).toEqual([{ reasons: ["foundSomeone", "tooMuchNoise"] }]),
    );
    await waitFor(() =>
      expect(
        api.calls.some((call) => call.method === "DELETE" && call.url === "/api/me"),
      ).toBe(true),
    );
  });
});
