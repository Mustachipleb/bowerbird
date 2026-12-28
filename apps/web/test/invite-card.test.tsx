import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import { InviteSection } from "~/components/InviteSection";

/**
 * The invitation card (character pass P6-6, HANDOFF §5B): a freshly
 * created single-use code renders as a physical invitation — the Key
 * motif, a perforated tear-off strip — with two hand-over controls: the
 * code alone, or a localized copy-as-text invitation. The code still
 * shows once, is expirable, and is never sent anywhere but the clipboard
 * the member controls; no QR, no external service, no new requests.
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BALANCE = {
  available: 3,
  cap: 5,
  perMonth: 2,
  issued: 0,
  paused: false,
};

const CREATED = {
  code: "ABCDEF0123456789",
  expiresAt: "2027-01-11T00:00:00.000Z",
};

/** A fetch stub speaking the invite endpoints; records every URL seen. */
function stubInviteApi() {
  const seen: string[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    seen.push(`${method} ${url}`);
    if (url === "/api/invites/balance") {
      return Response.json(BALANCE);
    }
    if (url === "/api/invites" && method === "POST") {
      return Response.json(CREATED);
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return seen;
}

/** A clipboard stub recording what was copied. */
function stubClipboard(): string[] {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });
  return copied;
}

function renderSection() {
  const client = createQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <InviteSection />
    </QueryClientProvider>,
  );
}

describe("InviteSection (invitation card — P6-6)", () => {
  it("renders the balance and the create control before any code exists", async () => {
    stubInviteApi();
    await i18n.changeLanguage("nl");
    renderSection();

    expect(
      await screen.findByText("3 van de 5 uitnodigingen beschikbaar"),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Nieuwe uitnodiging" })).toBeDefined();
  });

  it("shows the created code once, as a card with the Key motif", async () => {
    stubInviteApi();
    stubClipboard();
    await i18n.changeLanguage("nl");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Nieuwe uitnodiging" }));

    // The card: one-time copy, the formatted code, the expiry.
    expect(await screen.findByText("Je uitnodiging staat klaar — één keer te gebruiken:")).toBeDefined();
    expect(screen.getByText("ABCD-EF01-2345-6789")).toBeDefined();
    expect(screen.getByText(/Geldig tot/)).toBeDefined();
    // The invitation moment is marked by the Key motif (decorative).
    const card = screen.getByText("ABCD-EF01-2345-6789").closest("div");
    expect(card?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    // The create button is gone while the code is displayed.
    expect(screen.queryByRole("button", { name: "Nieuwe uitnodiging" })).toBeNull();
  });

  it("copies the code alone — formatted, ready to paste into redemption", async () => {
    stubInviteApi();
    const copied = stubClipboard();
    await i18n.changeLanguage("nl");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Nieuwe uitnodiging" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kopieer code" }));

    await waitFor(() => expect(copied).toEqual(["ABCD-EF01-2345-6789"]));
    expect(await screen.findByText("Gekopieerd!")).toBeDefined();
  });

  it("copies the localized copy-as-text invitation", async () => {
    stubInviteApi();
    const copied = stubClipboard();
    await i18n.changeLanguage("fr");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Nouvelle invitation" }));
    fireEvent.click(await screen.findByRole("button", { name: "Copier l’invitation" }));

    await waitFor(() => expect(copied).toHaveLength(1));
    // The text carries the formatted code and the localized expiry.
    expect(copied[0]).toContain("ABCD-EF01-2345-6789");
    expect(copied[0]).toContain("Bowerbird");
    expect(copied[0]).toMatch(/Valable jusqu’au/);
    expect(await screen.findByText("Invitation copiée !")).toBeDefined();
  });

  it("makes no request beyond the invite endpoints — no QR service, no tracking", async () => {
    const seen = stubInviteApi();
    stubClipboard();
    await i18n.changeLanguage("en");
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "New invite" }));
    fireEvent.click(await screen.findByRole("button", { name: "Copy invitation" }));

    await waitFor(() =>
      expect(seen.filter((u) => u.startsWith("POST /api/invites"))).toHaveLength(1),
    );
    for (const url of seen) {
      expect(url).not.toMatch(/qr|track|analytic/i);
    }
  });
});