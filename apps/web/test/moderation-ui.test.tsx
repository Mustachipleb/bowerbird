import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type {
  ModerationReport,
  ModerationReportList,
  Report,
  ReportList,
  TransparencyMetrics,
} from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import AdminPage from "~/routes/$lang.admin";
import TransparencyPage from "~/routes/$lang.transparency";
import AccountPage from "~/routes/$lang.account";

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
  role: "admin",
  passkeyCount: 0,
};

const MEMBER_SESSION = { ...SESSION, role: "member", email: "lid@bowerbird.test" };

const REPORT_ID = "33333333-3333-4333-8333-333333333333";
const REPORTER = "11111111-1111-4111-8111-111111111111";
const TARGET = "22222222-2222-4222-8222-222222222222";

const QUEUE_REPORT: ModerationReport = {
  id: REPORT_ID,
  category: "harassment",
  status: "pending",
  createdAt: "2026-12-26T10:00:00.000Z",
  resolution: null,
  statementOfReason: null,
  appealStatus: "none",
  reporterUserId: REPORTER,
  targetUserId: TARGET,
  details: "Repeated unwanted messages.",
  reviewedAt: null,
  reviewedByUserId: null,
};

const METRICS: TransparencyMetrics = {
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  reportsReceived: 12,
  reportsResolved: 9,
  reportsDismissed: 3,
  moderationActions: { warning: 4, suspension: 2, ban: 1, pauseInvites: 1, resumeInvites: 1 },
  appealsReceived: 2,
  appealsUpheld: 1,
  medianFirstResponseDays: 1.5,
  genderBalance: { women: 120, men: 90, nonbinary: 10, undisclosed: 30 },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub for the moderation-UI tests: session (role configurable),
 * the admin queues, the transparency endpoint and the account-page
 * plumbing. Records the action/appeal/complaint bodies.
 */
function stubModerationUiApi(
  options: {
    session?: typeof SESSION;
    queue?: ModerationReportList;
    metrics?: TransparencyMetrics;
    reports?: ReportList;
    notices?: Report[];
  } = {},
) {
  const actions: Record<string, unknown>[] = [];
  const appeals: Record<string, unknown>[] = [];
  const complaints: Record<string, unknown>[] = [];

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/auth/session") return jsonResponse(options.session ?? SESSION);
    if (url === "/api/admin/reports")
      return jsonResponse(options.queue ?? { reports: [QUEUE_REPORT] });
    if (url === "/api/admin/appeals") return jsonResponse({ appeals: [] });
    if (url === "/api/admin/reports" + "/" + REPORT_ID + "/action" && method === "POST") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      actions.push(body);
      return jsonResponse({ ...QUEUE_REPORT, status: "resolved", resolution: body.action });
    }
    if (url === "/api/transparency") return jsonResponse(options.metrics ?? METRICS);
    if (url === "/api/me/reports" && method === "GET")
      return jsonResponse(options.reports ?? { reports: [] });
    if (url === "/api/me/moderation-notices")
      return jsonResponse({ notices: options.notices ?? [] });
    if (url === "/api/me/appeals" && method === "GET") return jsonResponse({ appeals: [] });
    if (url.endsWith("/appeal") && method === "POST") {
      appeals.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return jsonResponse(
        {
          id: "44444444-4444-4444-8444-444444444444",
          kind: "appeal",
          reportId: REPORT_ID,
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
    if (url === "/api/me/appeals" && method === "POST") {
      complaints.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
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
    if (url === "/api/invites/balance")
      return jsonResponse({ used: 0, budget: 3, invitePaused: false });
    if (url === "/api/me/profile") return jsonResponse(null);
    if (url === "/api/me/photos") return jsonResponse([]);
    if (url === "/api/me/notification-preferences")
      return jsonResponse({ newMatch: false, newMessage: false });
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { actions, appeals, complaints };
}

function renderAt(path: string, ui: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={createQueryClient()}>
        <Routes>
          <Route path="/:lang/admin" element={ui} />
          <Route path="/:lang/transparency" element={ui} />
          <Route path="/:lang/account" element={ui} />
          <Route path="/:lang/join" element={<p>join-page-marker</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("AdminPage (moderation surface)", () => {
  it("shows members the not-admin message", async () => {
    stubModerationUiApi({ session: MEMBER_SESSION });
    await i18n.changeLanguage("nl");
    renderAt("/nl/admin", <AdminPage />);
    expect(await screen.findByText("Deze omgeving is voor beheerders.")).toBeDefined();
  });

  it("queues reports internally and applies a warned action with a statement", async () => {
    const api = stubModerationUiApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/admin", <AdminPage />);

    // The internal view: category, date, both member ids and the details.
    expect(await screen.findByText(/Intimidatie/)).toBeDefined();
    const card = screen.getByText(/Intimidatie/).closest("li") as HTMLElement;
    expect(within(card).getByText(REPORTER)).toBeDefined();
    expect(within(card).getByText(TARGET)).toBeDefined();
    expect(within(card).getByText("Repeated unwanted messages.")).toBeDefined();

    // Choosing warning reveals the required statement field.
    const select = within(card).getByLabelText("Actie");
    fireEvent.change(select, { target: { value: "warning" } });
    const statement = within(card).getByLabelText(/Motivering/);
    fireEvent.change(statement, { target: { value: "We warnings verstuurd." } });
    fireEvent.click(within(card).getByRole("button", { name: "Actie uitvoeren" }));

    await waitFor(() => expect(api.actions).toHaveLength(1));
    expect(api.actions[0]).toEqual({
      action: "warning",
      statementOfReason: "We warnings verstuurd.",
    });
  });

  it("renders a reviewed report without the action form", async () => {
    stubModerationUiApi({
      queue: {
        reports: [
          {
            ...QUEUE_REPORT,
            status: "dismissed",
            resolution: null,
          },
        ],
      },
    });
    await i18n.changeLanguage("nl");
    renderAt("/nl/admin", <AdminPage />);

    expect(await screen.findByText(/Intimidatie/)).toBeDefined();
    const card = screen.getByText(/Intimidatie/).closest("li") as HTMLElement;
    expect(within(card).queryByRole("button", { name: "Actie uitvoeren" })).toBeNull();
    expect(within(card).getByText("Geen actie ondernomen")).toBeDefined();
  });
});

describe("TransparencyPage (public aggregates)", () => {
  it("renders the year's aggregates and the single point of contact", async () => {
    stubModerationUiApi();
    await i18n.changeLanguage("nl");
    renderAt("/nl/transparency", <TransparencyPage />);

    // Heading-scoped: the public shell's header also carries the
    // "Transparantie" link (design.md §4).
    expect(await screen.findByRole("heading", { name: "Transparantie" })).toBeDefined();
    // Wait for the DATA (the heading renders while loading).
    expect(await screen.findByText("Meldingen ontvangen")).toBeDefined();
    // The received count renders.
    expect(screen.getByText("12")).toBeDefined();
    // Action + gender rows.
    expect(screen.getByText("Het lid gewaarschuwd")).toBeDefined();
    expect(screen.getByText("Vrouwen")).toBeDefined();
    // Median response renders as days.
    expect(screen.getByText("1.5")).toBeDefined();
    // Single point of contact: the in-app complaint flow. Heading-scoped:
    // the "On this page" TOC also carries the section title (design.md §5).
    expect(screen.getByRole("heading", { name: "Enkel contactpunt" })).toBeDefined();
    expect(screen.getByText(/klachtenformulier in de app/)).toBeDefined();
  });

  it("renders the fr surface", async () => {
    stubModerationUiApi();
    await i18n.changeLanguage("fr");
    renderAt("/fr/transparency", <TransparencyPage />);
    // Heading-scoped: the public shell's header also carries the link.
    expect(await screen.findByRole("heading", { name: "Transparence" })).toBeDefined();
    // Wait for the DATA (the heading renders while loading).
    expect(await screen.findByText("Signalements reçus")).toBeDefined();
    // Heading-scoped: the "On this page" TOC also carries the title.
    expect(screen.getByRole("heading", { name: "Point de contact unique" })).toBeDefined();
  });
});

describe("TrustSection: notices, appeals and complaints", () => {
  const RESOLVED_REPORT: Report = {
    id: REPORT_ID,
    category: "harassment",
    status: "resolved",
    createdAt: "2026-12-20T10:00:00.000Z",
    resolution: "warning",
    statementOfReason: "We hebben het lid gewaarschuwd.",
    appealStatus: "none",
  };

  const NOTICE: Report = {
    id: "55555555-5555-5555-8555-555555555555",
    category: "spam_or_scam",
    status: "resolved",
    createdAt: "2026-12-21T10:00:00.000Z",
    resolution: "suspension",
    statementOfReason: "Herhaalde scam-links.",
    appealStatus: "none",
  };

  it("offers the appeal on a resolved report and files it", async () => {
    const api = stubModerationUiApi({
      session: MEMBER_SESSION,
      reports: { reports: [RESOLVED_REPORT] },
    });
    await i18n.changeLanguage("nl");
    renderAt("/nl/account", <AccountPage />);

    // The resolved report shows its status + statement…
    expect(await screen.findByText(/We hebben het lid gewaarschuwd/)).toBeDefined();
    // …and the appeal flow.
    fireEvent.click(screen.getByRole("button", { name: "Beroep aantekenen" }));
    const details = screen.getByLabelText("Waarom kom je in beroep?");
    fireEvent.change(details, { target: { value: "Ik oneens met de beslissing." } });
    fireEvent.click(screen.getByRole("button", { name: "Beroep versturen" }));

    await waitFor(() => expect(api.appeals).toHaveLength(1));
    expect(api.appeals[0]).toEqual({ details: "Ik oneens met de beslissing." });
  });

  it("shows the notices the member is owed (DSA Art. 17)", async () => {
    stubModerationUiApi({ session: MEMBER_SESSION, notices: [NOTICE] });
    await i18n.changeLanguage("nl");
    renderAt("/nl/account", <AccountPage />);

    expect(await screen.findByText("Beslissingen die jou raken")).toBeDefined();
    expect(screen.getByText(/Herhaalde scam-links/)).toBeDefined();
    expect(screen.getByText(/Het lid opgeschort/)).toBeDefined();
  });

  it("files a complaint through the single point of contact", async () => {
    const api = stubModerationUiApi({ session: MEMBER_SESSION });
    await i18n.changeLanguage("nl");
    renderAt("/nl/account", <AccountPage />);

    const label = await screen.findByLabelText("Klacht of opmerking over de dienst");
    fireEvent.change(label, { target: { value: "De dienst verwarde mij." } });
    fireEvent.click(screen.getByRole("button", { name: "Klacht versturen" }));

    await waitFor(() => expect(api.complaints).toHaveLength(1));
    expect(api.complaints[0]).toEqual({ details: "De dienst verwarde mij." });
  });
});
