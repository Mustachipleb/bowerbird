import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type {
  Conversation,
  ConversationStatus,
  IntroductionCandidate,
  Message,
  NotificationPreferences,
} from "@bowerbird/contracts";

import axe from "axe-core";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import { NotificationSettings } from "~/components/NotificationSettings";
import ConversationsPage from "~/routes/$lang.conversations";
import ConversationsArchivedPage from "~/routes/$lang.conversations.archived";
import ConversationPage from "~/routes/$lang.conversation";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SESSION = {
  id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

const CANDIDATE: IntroductionCandidate = {
  userId: "11111111-1111-4111-8111-111111111111",
  gender: "woman",
  pronouns: "she/her",
  birthYear: 1990,
  city: "Gent",
  bio: "Test bio one",
  languages: ["nl"],
  photoIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
};

const CONVERSATION_ID = "bbbbbbbb-2222-4222-8222-222222222222";

function conversation(status: ConversationStatus): Conversation {
  return {
    id: CONVERSATION_ID,
    matchId: "33333333-3333-4333-8333-333333333333",
    status,
    openedAt: "2026-12-27T09:00:00.000Z",
    closedAt: status === "closed" ? "2026-12-28T09:00:00.000Z" : null,
    archivedAt: status === "archived" ? "2026-12-28T09:00:00.000Z" : null,
    lastActivityAt: "2026-12-27T10:00:00.000Z",
    prompt: { key: "sharedIntent", params: { intent: "relationship" } },
    withUser: CANDIDATE,
  };
}

const MINE: Message = {
  id: "cccccccc-4444-4444-8444-444444444444",
  conversationId: CONVERSATION_ID,
  senderId: SESSION.id,
  body: "Hoi! Leuk dat we een match zijn.",
  createdAt: "2026-12-27T10:00:00.000Z",
};

const THEIRS: Message = {
  id: "dddddddd-5555-4555-8555-555555555555",
  conversationId: CONVERSATION_ID,
  senderId: CANDIDATE.userId,
  body: "Hallo! Ik ook.",
  createdAt: "2026-12-27T10:05:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub that speaks the conversation endpoints (M4). Mutations move
 * the in-memory state the way the real API does — a close flips the status,
 * a send appends the message — so the refetches after each mutation show
 * the settled truth. Unexpected URLs throw: a page that reaches for an
 * endpoint that does not exist fails the test loudly.
 */
function stubConversationsApi(
  options: {
    conversation?: Conversation;
    messages?: Message[];
    prefs?: NotificationPreferences;
    /** Serve an empty list (no conversations at all). */
    empty?: boolean;
  } = {},
) {
  let state = options.conversation ?? conversation("active");
  let messages = options.messages ?? [MINE, THEIRS];
  let prefs: NotificationPreferences =
    options.prefs ?? { newMatch: false, newMessage: false, quietHoursEnabled: false };
  const posts: { body: string }[] = [];
  const prefPuts: Record<string, unknown>[] = [];

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/auth/session") {
      return jsonResponse(SESSION);
    }
    if (url === "/api/me/notification-preferences") {
      if (method === "PUT") {
        const patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
        prefPuts.push(patch);
        prefs = { ...prefs, ...(patch as NotificationPreferences) };
        return jsonResponse(prefs);
      }
      return jsonResponse(prefs);
    }
    // The list carries everything (the UI splits active vs archive itself);
    // the archived view asks for the archived filter explicitly.
    if (url === "/api/me/conversations" || url === "/api/me/conversations?status=archived") {
      const archivedOnly = url.endsWith("status=archived");
      const conversations =
        options.empty || (archivedOnly && state.status !== "archived") ? [] : [state];
      return jsonResponse({ conversations });
    }
    if (/^\/api\/me\/conversations\/[^/]+\/messages$/.test(url)) {
      if (method === "POST") {
        const payload = JSON.parse(String(init?.body)) as { body: string };
        posts.push(payload);
        const message: Message = {
          id: "eeeeeeee-6666-4666-8666-666666666666",
          conversationId: state.id,
          senderId: SESSION.id,
          body: payload.body,
          createdAt: "2026-12-27T11:00:00.000Z",
        };
        messages = [...messages, message];
        return jsonResponse(message, 201);
      }
      return jsonResponse({ messages });
    }
    if (/^\/api\/me\/conversations\/[^/]+\/close$/.test(url)) {
      state = { ...state, status: "closed", closedAt: "2026-12-28T09:00:00.000Z" };
      return jsonResponse(state);
    }
    if (/^\/api\/me\/conversations\/[^/]+\/restore$/.test(url)) {
      state = { ...state, status: "active", archivedAt: null };
      return jsonResponse(state);
    }
    if (/^\/api\/me\/conversations\/[^/]+$/.test(url)) {
      return jsonResponse(state);
    }
    if (/^\/api\/photos\/[^/]+$/.test(url)) {
      return new Response("jpeg-bytes", { headers: { "Content-Type": "image/jpeg" } });
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { posts, prefPuts, fetchMock };
}

function renderAt(path: string, ui: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={createQueryClient()}>
        <Routes>
          <Route path="/:lang/conversations/archived" element={ui} />
          <Route path="/:lang/conversations/:id" element={ui} />
          <Route path="/:lang/conversations" element={ui} />
          <Route path="/:lang/join" element={<p>join-page-marker</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** The forbidden affordances (spec §4.5): nothing that implies pressure. */
const BANNED_AFFORDANCES =
  /gelezen|online|aan het typen|typiqueert|onleesbaar|leeskopie|unread|read receipt|typing…/i;

describe("ConversationsPage (list)", () => {
  it("renders the quiet list with facts, status and a link into the thread", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations", <ConversationsPage />);

    expect(await screen.findByRole("heading", { name: "Gesprekken" })).toBeDefined();
    // The counterpart privacy floor — the same facts as introductions.
    expect(await screen.findByText("Gent · 1990 · Nederlands")).toBeDefined();
    expect(screen.getByText("she/her")).toBeDefined();
    // An active conversation shows its (only) activity line — a date, no count.
    expect(screen.getByText(/Laatste activiteit:/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Open gesprek" })).toBeDefined();
  });

  it("shows closed endings inline as a state, not a deletion", async () => {
    stubConversationsApi({ conversation: conversation("closed") });
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations", <ConversationsPage />);

    expect(await screen.findByText("Afgesloten")).toBeDefined();
    expect(screen.getByRole("link", { name: "Open gesprek" })).toBeDefined();
  });

  it("renders the archive view with its own heading and empty copy", async () => {
    // The archived view filters to archived — the stub returns nothing for
    // an active conversation, which exercises the empty state.
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations/archived", <ConversationsArchivedPage />);

    expect(await screen.findByRole("heading", { name: "Archief" })).toBeDefined();
    expect(await screen.findByText(/Het archief is leeg/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Terug naar je gesprekken" })).toBeDefined();
  });

  it("shows archived conversations in the archive view", async () => {
    stubConversationsApi({ conversation: conversation("archived") });
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations/archived", <ConversationsArchivedPage />);

    expect(await screen.findByRole("heading", { name: "Archief" })).toBeDefined();
    expect(await screen.findByText("Gearchiveerd")).toBeDefined();
  });

  it("handles an empty list kindly — nothing to complete", async () => {
    stubConversationsApi({ empty: true });
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations", <ConversationsPage />);

    expect(await screen.findByText(/Nog geen gesprekken/)).toBeDefined();
    // No pressure copy, no FOMO — an empty list says so and nothing more.
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/mis je|iemand wacht|spreek nu/);
  });

  it("carries no read/online/typing affordance anywhere on the page", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/conversations", <ConversationsPage />);
    expect(await screen.findByRole("heading", { name: "Gesprekken" })).toBeDefined();

    expect(document.body.textContent ?? "").not.toMatch(BANNED_AFFORDANCES);
  });
});

describe("ConversationPage (thread)", () => {
  it("renders the opener scaffold, the thread and the composer (nl)", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    expect(await screen.findByRole("heading", { name: "Gesprek" })).toBeDefined();
    // The deterministic opener — shared declarations only, localized.
    expect(await screen.findByText(/Jullie opener/)).toBeDefined();
    expect(screen.getByText(/Jullie zoeken beiden: Een relatie/)).toBeDefined();

    // The thread: mine right, theirs left, timestamps — nothing more.
    expect(await screen.findByText(MINE.body)).toBeDefined();
    expect(screen.getByText(THEIRS.body)).toBeDefined();
    expect(screen.getByText("Berichten")).toBeDefined();

    // The thread as correspondence (P6-5): both stub messages share one
    // day, so there is exactly one dateline section, and its localized
    // date (italic serif) labels the day's messages.
    const daySections = screen
      .getAllByRole("region")
      .filter((region) => (region.getAttribute("aria-label") ?? "").includes("december"));
    expect(daySections).toHaveLength(1);
    expect(daySections[0]!.textContent).toContain("december");

    // The thread's opening line reads like a letter's first line.
    const firstBody = screen.getByText(MINE.body);
    expect(firstBody.className).toContain("font-serif");
    expect(firstBody.className).toContain("italic");
    // Later messages are ordinary text.
    expect(screen.getByText(THEIRS.body).className).not.toContain("italic");

    // The composer exists only while the conversation is active — and is
    // a note (P6-5): the folded-note motif decorates its label.
    expect(screen.getByLabelText("Bericht")).toBeDefined();
    expect(screen.getByRole("button", { name: "Versturen" })).toBeDefined();
    expect(screen.getByText("Bericht").closest("label")?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("sends a message through the composer (form submit)", async () => {
    const api = stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    const textarea = await screen.findByLabelText("Bericht");
    fireEvent.change(textarea, { target: { value: "Een tweede bericht." } });
    // happy-dom does not reliably fire submit on button clicks — submit the
    // form directly, which is what a click does in a real browser.
    fireEvent.submit((textarea as HTMLTextAreaElement).form as HTMLFormElement);

    await waitFor(() => expect(api.posts).toHaveLength(1));
    expect(api.posts[0]).toEqual({ body: "Een tweede bericht." });
    // The composer clears; the refetched thread shows the new message.
    expect(await screen.findByText("Een tweede bericht.")).toBeDefined();
  });

  it("closes gracefully through the two-step confirm — neutral for both", async () => {
    const api = stubConversationsApi();
    await i18n.changeLanguage("nl");
    renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Gesprek afsluiten" }));

    // Step 1 is a confirm, not an action: a stray tap cannot end a thread.
    expect(await screen.findByText(/Dit sluit het gesprek voor beide zijden af/)).toBeDefined();
    expect(api.posts.filter((p) => "body" in p)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Ja, afsluiten" }));

    // The refetch shows the closed state: neutral banner, no composer, no
    // close section — an ending is a state, nobody is blamed.
    expect(await screen.findByText(/Dit gesprek is afgesloten/)).toBeDefined();
    expect(screen.queryByLabelText("Bericht")).toBeNull();
    expect(screen.queryByRole("button", { name: "Gesprek afsluiten" })).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(BANNED_AFFORDANCES);
  });

  it("keeps the thread readable when closed — no composer, no blame", async () => {
    stubConversationsApi({ conversation: conversation("closed") });
    await i18n.changeLanguage("nl");
    renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    expect(await screen.findByText(/Dit gesprek is afgesloten/)).toBeDefined();
    expect(await screen.findByText(MINE.body)).toBeDefined();
    expect(screen.queryByLabelText("Bericht")).toBeNull();
    expect(screen.getByText("Dit gesprek accepteert geen nieuwe berichten meer.")).toBeDefined();
  });

  it("restores an archived conversation with one tap", async () => {
    const api = stubConversationsApi({ conversation: conversation("archived") });
    await i18n.changeLanguage("nl");
    renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    expect(await screen.findByText(/Dit gesprek was 30 dagen lang stil/)).toBeDefined();
    // An archived conversation refuses sends until restored.
    expect(screen.queryByLabelText("Bericht")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Heropenen" }));

    // The refetch shows it active again — composer back, archive banner gone.
    expect(await screen.findByLabelText("Bericht")).toBeDefined();
    expect(screen.queryByText(/Dit gesprek was 30 dagen lang stil/)).toBeNull();
    expect(api.fetchMock.mock.calls.some(([url]) => String(url).endsWith("/restore"))).toBe(true);
  });

  it("renders the fr surface (formal vous)", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("fr");
    renderAt(`/fr/conversations/${CONVERSATION_ID}`, <ConversationPage />);

    expect(await screen.findByRole("heading", { name: "Conversation" })).toBeDefined();
    expect(await screen.findByText(/Votre intro/)).toBeDefined();
    expect(screen.getByLabelText("Message")).toBeDefined();
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDefined();
  });

  it("renders no raw i18n keys anywhere on the thread", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    const { container } = renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);
    expect(await screen.findByText(MINE.body)).toBeDefined();
    const rawKeys = [...container.querySelectorAll("button, h1, h2, p, li, article, span")]
      .map((el) => el.textContent ?? "")
      .filter((text) => /(^|\s)conversations\.[a-z]/.test(text));
    expect(rawKeys).toEqual([]);
  });
});

describe("NotificationSettings (opt-in, default off)", () => {
  it("shows both toggles off by default and saves an opt-in per click", async () => {
    const api = stubConversationsApi();
    await i18n.changeLanguage("nl");
    render(
      <QueryClientProvider client={createQueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Notificaties" })).toBeDefined();
    const matchToggle = await screen.findByRole("checkbox", { name: /Nieuwe match/ });
    const messageToggle = screen.getByRole("checkbox", { name: /Nouveau|Nieuw bericht/ });
    expect((matchToggle as HTMLInputElement).checked).toBe(false);
    expect((messageToggle as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("Standaard staan beide uit.")).toBeDefined();

    fireEvent.click(matchToggle);
    await waitFor(() => expect(api.prefPuts).toEqual([{ newMatch: true }]));
    expect(await screen.findByText("Opgeslagen.")).toBeDefined();
  });

  it("offers only the real toggles — nothing to re-engage with", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    render(
      <QueryClientProvider client={createQueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );

    // Three checkboxes exist: the two real event types + quiet hours
    // (P6-8, a courtesy delivery window — not an engagement control).
    const toggles = await screen.findAllByRole("checkbox");
    expect(toggles).toHaveLength(3);
    // No "liked you", no reminder, no re-engagement control (the intro
    // copy may mention them only to say the product has none).
    for (const toggle of toggles) {
      const label = toggle.closest("label")?.textContent ?? "";
      expect(label).not.toMatch(/vindt je leuk|herinnering|re-engagement/i);
    }
  });

  it("quiet hours (P6-8): a courtesy window toggle, default off, that says what it never holds", async () => {
    const api = stubConversationsApi();
    await i18n.changeLanguage("nl");
    render(
      <QueryClientProvider client={createQueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );

    const quiet = await screen.findByRole("checkbox", { name: /Stille uren/ });
    expect((quiet as HTMLInputElement).checked).toBe(false);
    // The promise is stated, not implied: auth/security mail is never held.
    expect(screen.getByText(/beveiligingsmail worden nooit tegengehouden/)).toBeDefined();

    fireEvent.click(quiet);
    await waitFor(() => expect(api.prefPuts).toEqual([{ quietHoursEnabled: true }]));
    expect(await screen.findByText("Opgeslagen.")).toBeDefined();
  });

  it("offers no push row in a browser without push support (fail-safe)", async () => {
    const api = stubConversationsApi();
    await i18n.changeLanguage("nl");
    render(
      <QueryClientProvider client={createQueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );

    await screen.findByRole("heading", { name: "Notificaties" });
    // No PushManager in the test browser: the push row must not render and
    // the public-key query must stay disabled (no fetch — stubConversationsApi
    // throws on unexpected URLs, so this is a hard guarantee).
    expect(screen.queryByText(/Pushmeldingen op dit apparaat/)).toBeNull();
    const pushKeyFetches = api.fetchMock.mock.calls.filter(
      ([input]) => String(input) === "/api/push/public-key",
    );
    expect(pushKeyFetches).toHaveLength(0);
  });
});

describe("accessibility (axe — zero serious/critical violations)", () => {
  /**
   * Component-level axe over the settled pages (the e2e suite runs the
   * real-browser gate; this catches regressions in the markup itself).
   */
  it("the conversation list has no serious/critical violations", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    const { container } = renderAt("/nl/conversations", <ConversationsPage />);
    await screen.findByText("Gent · 1990 · Nederlands");

    const result = await axe.run(container);
    const blocking = result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    if (result.violations.length > 0) {
      console.warn(
        `[axe] conversations list: ${result.violations.length} violation(s): ` +
          result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
      );
    }
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))).toEqual(
      [],
    );
  });

  it("the conversation thread has no serious/critical violations", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    const { container } = renderAt(`/nl/conversations/${CONVERSATION_ID}`, <ConversationPage />);
    await screen.findByText(MINE.body);

    const result = await axe.run(container);
    const blocking = result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    if (result.violations.length > 0) {
      console.warn(
        `[axe] conversation thread: ${result.violations.length} violation(s): ` +
          result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
      );
    }
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))).toEqual(
      [],
    );
  });

  it("the notification settings card has no serious/critical violations", async () => {
    stubConversationsApi();
    await i18n.changeLanguage("nl");
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <NotificationSettings />
      </QueryClientProvider>,
    );
    await screen.findByRole("checkbox", { name: /Nieuwe match/ });

    const result = await axe.run(container);
    const blocking = result.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact })))).toEqual(
      [],
    );
  });
});
