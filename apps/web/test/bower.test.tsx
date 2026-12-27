import type { ReactElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import type { Profile } from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { createQueryClient } from "~/lib/session";
import BowerPage from "~/routes/$lang.bower";
import { DealbreakersSection } from "~/components/bower/DealbreakersSection";
import { IdentitySection } from "~/components/bower/IdentitySection";
import { LookingForSection } from "~/components/bower/LookingForSection";
import { PhotosSection } from "~/components/bower/PhotosSection";
import { QuestionnaireSection } from "~/components/bower/QuestionnaireSection";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

const SESSION = {
  id: PROFILE.userId,
  email: "duo@bowerbird.test",
  locale: "nl",
  role: "member",
  passkeyCount: 0,
};

const PHOTO = {
  id: "7c2e9d41-1234-4abc-8def-0123456789ab",
  contentType: "image/jpeg" as const,
  width: 1600,
  height: 896,
  sizeBytes: 4096,
  createdAt: "2026-12-26T00:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fetch stub that speaks the bower endpoints. Returns the recorder so
 * tests can assert on PUT bodies (section-wise patches) and POST/DELETE
 * calls.
 */
function stubBowerApi(
  options: {
    session?: typeof SESSION | null;
    profile?: Profile;
    photos?: (typeof PHOTO)[];
  } = {},
) {
  const puts: Record<string, unknown>[] = [];
  const posts: FormData[] = [];
  const deletes: string[] = [];
  // Stateful so the post-upload refetch sees the new photo.
  let photos = options.photos ?? [];

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/auth/session") {
      return options.session === null
        ? jsonResponse({ code: "unauthorized" }, 401)
        : jsonResponse(options.session ?? SESSION);
    }
    if (url === "/api/me/profile") {
      if (method === "PUT") {
        const patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
        puts.push(patch);
        // The server normalises a cleared attraction/languages to [] before
        // returning (profiles.service.ts — the stored shape is always an
        // array); the stub mirrors that so the response satisfies
        // profileSchema exactly like the real endpoint.
        const merged: Record<string, unknown> = { ...PROFILE, ...options.profile, ...patch };
        if (!Array.isArray(merged.attraction)) merged.attraction = [];
        if (!Array.isArray(merged.languages)) merged.languages = [];
        return jsonResponse(merged);
      }
      return jsonResponse(options.profile ?? PROFILE);
    }
    if (url === "/api/me/photos") {
      if (method === "POST") {
        posts.push(init?.body as FormData);
        photos = [...photos, PHOTO];
        return jsonResponse(PHOTO, 201);
      }
      return jsonResponse(photos);
    }
    if (/^\/api\/me\/photos\/[^/]+$/.test(url)) {
      if (method === "DELETE") {
        deletes.push(url);
        photos = photos.filter((photo) => photo.id !== url.split("/").pop());
        return new Response("", { status: 204 });
      }
      return new Response("jpeg-bytes", { headers: { "Content-Type": "image/jpeg" } });
    }
    throw new Error(`unexpected fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { puts, posts, deletes, fetchMock };
}

function withProviders(ui: ReactElement) {
  return render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>);
}

describe("BowerPage (route)", () => {
  it("redirects to the join page without a session", async () => {
    stubBowerApi({ session: null });
    await i18n.changeLanguage("nl");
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
    expect(await screen.findByText("join-page-marker")).toBeDefined();
  });

  it("renders every section when signed in (Dutch)", async () => {
    stubBowerApi();
    await i18n.changeLanguage("nl");
    render(
      <MemoryRouter initialEntries={["/nl/bower"]}>
        <QueryClientProvider client={createQueryClient()}>
          <BowerPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    // Six sections, and no completeness metric anywhere (spec §4.1).
    expect(await screen.findByRole("heading", { name: "Identiteit" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Waar je naar zoekt" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Jouw verhaal" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Foto's" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Dealbreakers" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Waarden & tempo" })).toBeDefined();
    // Heading-scoped: the member shell's nav also carries the "Je bower"
    // label (design.md §4), so a plain-text query would match both.
    expect(screen.getByRole("heading", { name: "Je bower" })).toBeDefined();
  });

  it("renders no raw i18n keys anywhere on the page", async () => {
    // Every control derives its label from an enum slug (camel-casing etc.);
    // a derivation that misses the catalog shows the raw key instead. i18next
    // returns the key itself on a miss, so scanning the rendered text catches
    // any mismatch — across every select, chip and heading at once.
    stubBowerApi();
    await i18n.changeLanguage("nl");
    const { container } = render(
      <MemoryRouter initialEntries={["/nl/bower"]}>
        <QueryClientProvider client={createQueryClient()}>
          <BowerPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Identiteit" });
    const rawKeys = [...container.querySelectorAll("option, button, h2, p, legend")]
      .map((el) => el.textContent ?? "")
      .filter((text) => /(^|\s)bower\.[a-z]/.test(text));
    expect(rawKeys).toEqual([]);
  });
});

describe("IdentitySection", () => {
  it("toggles attraction chips and saves the section-wise patch", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<IdentitySection profile={PROFILE} />);

    expect(screen.getByRole("heading", { name: "Identiteit" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Vrouwen" }));
    fireEvent.click(screen.getByRole("button", { name: "Non-binaire mensen" }));
    expect(screen.getByRole("button", { name: "Vrouwen" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Mannen" }).getAttribute("aria-pressed")).toBe(
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    // Only the identity section travels; untouched fields are null (cleared),
    // never missing — the section's UI state is the full truth for it.
    expect(api.puts[0]).toEqual({
      gender: null,
      genderNote: null,
      pronouns: null,
      attraction: ["women", "nonbinary_people"],
      languages: null,
    });
    expect(await screen.findByText("Opgeslagen")).toBeDefined();
  });

  it("toggles spoken-language chips and saves them (or clears to null)", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<IdentitySection profile={PROFILE} />);

    // Chips show each language in its own language (locale catalogue).
    fireEvent.click(screen.getByRole("button", { name: "Nederlands" }));
    fireEvent.click(screen.getByRole("button", { name: "Français" }));
    expect(screen.getByRole("button", { name: "Nederlands" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe(
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    expect(api.puts[0]).toMatchObject({ languages: ["nl", "fr"] });

    // Clearing the selection undeclares languages: the patch sends null
    // (stored as [] — matching then falls back to the account locale).
    fireEvent.click(screen.getByRole("button", { name: "Nederlands" }));
    fireEvent.click(screen.getByRole("button", { name: "Français" }));
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(2));
    expect(api.puts[1]).toMatchObject({ languages: null });
  });
});

describe("LookingForSection", () => {
  it("surfaces non-integer numeric input instead of silently clearing it (audit F6)", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<LookingForSection profile={PROFILE} />);

    const birthYear = document.getElementById("bower-birth-year") as HTMLInputElement;
    fireEvent.change(birthYear, { target: { value: "1990.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));

    // The invalid value is surfaced with a localized message and nothing is
    // sent — the old numberOrNull turned it into null and lost the input.
    expect(await screen.findByText("Vul een geldig getal in.")).toBeDefined();
    expect(api.puts).toHaveLength(0);

    // Typing a valid value clears the error; the save now travels.
    fireEvent.change(birthYear, { target: { value: "1990" } });
    expect(screen.queryByText("Vul een geldig getal in.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    expect(api.puts[0]).toMatchObject({ birthYear: 1990 });
  });
});

describe("QuestionnaireSection", () => {
  it("caps the value picks at five and keeps them unranked", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<QuestionnaireSection profile={PROFILE} />);

    const picks = ["Eerlijkheid", "Loyaliteit", "Mildheid", "Humor", "Nieuwsgierigheid"];
    for (const label of picks) fireEvent.click(screen.getByRole("button", { name: label }));

    // The sixth pick disables itself; deselecting re-enables it.
    const sixth = screen.getByRole("button", { name: "Creativiteit" });
    expect((sixth as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Loyaliteit" }));
    expect(
      (screen.getByRole("button", { name: "Creativiteit" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Loyaliteit" }));

    expect(await screen.findByText(/5 van 5 gekozen/)).toBeDefined();

    // The pace card travels with the same save.
    const pace = document.getElementById("bower-meeting-pace") as HTMLSelectElement;
    fireEvent.change(pace, { target: { value: "meet_soon" } });

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    const patch = api.puts[0] as {
      questionnaire: { values: string[]; paceCard: Record<string, string> };
    };
    // A set, in pick order (loyalty was re-picked last), with no ranking
    // field anywhere.
    expect(patch.questionnaire.values).toEqual([
      "honesty",
      "kindness",
      "humor",
      "curiosity",
      "loyalty",
    ]);
    expect(patch.questionnaire.paceCard).toEqual({ meetingPace: "meet_soon" });
  });
});

describe("DealbreakersSection", () => {
  it("only offers partner declarations once their topic is declared (no silent drop, audit F7)", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<DealbreakersSection profile={PROFILE} />);

    // No topic declared yet: the partner selects are not offered at all —
    // a choice that cannot be made cannot be silently dropped on save.
    expect(document.getElementById("bower-smoking-partner")).toBeNull();
    expect(document.getElementById("bower-faith-partner")).toBeNull();
    expect(document.getElementById("bower-politics-partner")).toBeNull();

    // Declare the topic, then the partner preference: both travel together.
    const habit = document.getElementById("bower-smoking-habit") as HTMLSelectElement;
    fireEvent.change(habit, { target: { value: "non_smoker" } });
    const partner = document.getElementById("bower-smoking-partner") as HTMLSelectElement;
    expect(partner).not.toBeNull();
    fireEvent.change(partner, { target: { value: "non_smoker_only" } });

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    expect((api.puts[0] as { dealbreakers: { smoking: unknown } }).dealbreakers.smoking).toEqual({
      habit: "non_smoker",
      partner: "non_smoker_only",
    });

    // Clearing the topic removes the partner choice with it — the payload
    // never carries a partner declaration without its topic.
    fireEvent.change(habit, { target: { value: "" } });
    expect(document.getElementById("bower-smoking-partner")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(2));
    expect((api.puts[1] as { dealbreakers: unknown }).dealbreakers).toEqual({});
  });

  it("asks the quit-entirely follow-up only for occasional smokers, and drops it otherwise", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    withProviders(<DealbreakersSection profile={PROFILE} />);

    const habit = document.getElementById("bower-smoking-habit") as HTMLSelectElement;
    const question = () =>
      screen.queryByText("Zou je volledig stoppen voor een potentiële partner?");
    expect(question()).toBeNull();

    // Occasional → the conditional deep-dive appears.
    fireEvent.change(habit, { target: { value: "occasional" } });
    expect(
      await screen.findByText("Zou je volledig stoppen voor een potentiële partner?"),
    ).toBeDefined();
    const quitCheckbox = document.getElementById("bower-smoking-quit") as HTMLInputElement;
    fireEvent.click(quitCheckbox);

    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    expect((api.puts[0] as { dealbreakers: { smoking: unknown } }).dealbreakers.smoking).toEqual({
      habit: "occasional",
      willingToQuit: true,
    });

    // Switching to regular hides the question — and the payload must not
    // carry willingToQuit (the server rejects it for non-occasional habits).
    fireEvent.change(habit, { target: { value: "regular" } });
    expect(question()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deel opslaan" }));
    await waitFor(() => expect(api.puts).toHaveLength(2));
    expect((api.puts[1] as { dealbreakers: { smoking: unknown } }).dealbreakers.smoking).toEqual({
      habit: "regular",
    });
  });
});

describe("PhotosSection", () => {
  it("uploads a photo through multipart and shows it", async () => {
    const api = stubBowerApi();
    await i18n.changeLanguage("nl");
    const { container } = withProviders(<PhotosSection />);

    expect(screen.getByText("Nog geen foto's.")).toBeDefined();

    const input = container.querySelector("#bower-photo-upload") as HTMLInputElement;
    const file = new File([new Uint8Array([255, 216, 255])], "cat.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(api.posts).toHaveLength(1));
    expect(api.posts[0]?.get("file")).toBeInstanceOf(File);

    // The refetch after upload renders the photo through the authenticated
    // byte endpoint (same-origin <img> carries the session cookie).
    const img = await screen.findByRole("img", { name: "Foto 1" });
    expect(img.getAttribute("src")).toBe(`/api/me/photos/${PHOTO.id}`);
  });

  it("enforces the six-photo cap in the UI", async () => {
    const photos = Array.from({ length: 6 }, (_, i) => ({
      ...PHOTO,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    }));
    stubBowerApi({ photos });
    await i18n.changeLanguage("nl");
    const { container } = withProviders(<PhotosSection />);

    await screen.findByRole("img", { name: "Foto 1" });
    expect((container.querySelector("#bower-photo-upload") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(
      screen.getByText(
        "Dat is het maximum (6 foto's). Verwijder er één om een andere toe te voegen.",
      ),
    ).toBeDefined();
  });

  it("deletes a photo", async () => {
    const api = stubBowerApi({ photos: [PHOTO] });
    await i18n.changeLanguage("nl");
    withProviders(<PhotosSection />);

    await screen.findByRole("img", { name: "Foto 1" });
    fireEvent.click(screen.getByRole("button", { name: "Verwijderen" }));

    await waitFor(() => expect(api.deletes).toEqual([`/api/me/photos/${PHOTO.id}`]));
  });
});
