import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "~/i18n/config";
import {
  applyReadingComfort,
  initReadingComfort,
  loadReadingComfort,
  saveReadingComfort,
} from "~/lib/reading-comfort";
import { ReadingComfort } from "~/components/ReadingComfort";

/**
 * Reading comfort (character pass P6-7, TODO P6-7): the preference is
 * client-only — persisted in localStorage, applied as data attributes on
 * <html> (never inline styles), never fetched from or sent to any server.
 * The OS prefers-reduced-motion setting is the default for the motion
 * comfort until the member chooses otherwise.
 */
const STORAGE_KEY = "bowerbird.reading-comfort";

afterEach(() => {
  cleanup();
  localStorage.removeItem(STORAGE_KEY);
  delete document.documentElement.dataset.largeText;
  delete document.documentElement.dataset.calmMotion;
});

describe("reading-comfort (lib)", () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
  });

  it("falls back to the OS motion setting when nothing is saved", () => {
    const prefs = loadReadingComfort();
    expect(prefs.largeText).toBe(false);
    // happy-dom reports no reduced-motion preference by default.
    expect(prefs.calmMotion).toBe(false);
  });

  it("round-trips a saved preference", () => {
    saveReadingComfort({ largeText: true, calmMotion: true });
    expect(loadReadingComfort()).toEqual({ largeText: true, calmMotion: true });
    // The raw value is plain JSON — no analytics, no envelope.
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({
      largeText: true,
      calmMotion: true,
    });
  });

  it("survives a corrupt or partial stored value", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(loadReadingComfort()).toEqual({ largeText: false, calmMotion: false });
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ largeText: "yes" }));
    expect(loadReadingComfort()).toEqual({ largeText: false, calmMotion: false });
  });

  it("applies via data attributes on <html> — and removes them when off", () => {
    applyReadingComfort({ largeText: true, calmMotion: true });
    expect(document.documentElement.dataset.largeText).toBe("true");
    expect(document.documentElement.dataset.calmMotion).toBe("true");
    applyReadingComfort({ largeText: false, calmMotion: false });
    expect(document.documentElement.dataset.largeText).toBeUndefined();
    expect(document.documentElement.dataset.calmMotion).toBeUndefined();
    // No inline styles anywhere on the document element.
    expect(document.documentElement.getAttribute("style")).toBeNull();
  });

  it("init applies the saved preference at startup", () => {
    saveReadingComfort({ largeText: true, calmMotion: false });
    initReadingComfort();
    expect(document.documentElement.dataset.largeText).toBe("true");
    expect(document.documentElement.dataset.calmMotion).toBeUndefined();
  });
});

describe("ReadingComfort (account controls)", () => {
  it("renders both comforts with accessible names and saves on toggle", async () => {
    await i18n.changeLanguage("nl");
    render(<ReadingComfort />);

    expect(await screen.findByRole("heading", { name: "Leescomfort" })).toBeDefined();
    // The on-device promise is stated, not implied.
    expect(screen.getByText(/alleen voor dit apparaat/)).toBeDefined();

    const largeText = screen.getByRole("checkbox", { name: /Grotere tekst/ });
    const calmMotion = screen.getByRole("checkbox", { name: /Rustiger beweging/ });
    expect(largeText).toBeDefined();
    expect(calmMotion).toBeDefined();

    fireEvent.click(largeText);
    fireEvent.click(calmMotion);

    // Persisted locally and applied immediately — attributes, not styles.
    expect(loadReadingComfort()).toEqual({ largeText: true, calmMotion: true });
    expect(document.documentElement.dataset.largeText).toBe("true");
    expect(document.documentElement.dataset.calmMotion).toBe("true");
    // A quiet confirmation — no save button, nothing to lose.
    expect(screen.getByRole("status").textContent).toContain("Opgeslagen");
  });

  it("never talks to any server — the component makes no requests", async () => {
    const fetchMock = vi.fn(() => {
      throw new Error("reading comfort must never fetch");
    });
    vi.stubGlobal("fetch", fetchMock);
    await i18n.changeLanguage("en");
    render(<ReadingComfort />);

    fireEvent.click(await screen.findByRole("checkbox", { name: /Larger text/ }));

    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});