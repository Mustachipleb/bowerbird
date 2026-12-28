/**
 * Reading comfort (character pass P6-7, TODO P6-7): two on-device
 * comforts — larger text and calmer motion.
 *
 * Client-only by decision: the preference lives in `localStorage` and is
 * applied as data attributes on `<html>` (never inline styles — the CSP
 * allows no inline styles, and no inline scripts beyond the hashed
 * bootstrap). Nothing is sent to the server, nothing is tied to the
 * account, and no analytics touch it. The OS `prefers-reduced-motion`
 * setting is honoured on top: it is the default for the motion comfort
 * until the member explicitly chooses otherwise (the always-on CSS media
 * query in app.css remains the floor regardless).
 */

const STORAGE_KEY = "bowerbird.reading-comfort";

export interface ReadingComfortPrefs {
  /** Slightly larger base text (rem scale). */
  largeText: boolean;
  /** Transitions/animations off, on request. */
  calmMotion: boolean;
}

/** The OS motion setting — the default until a choice is saved. */
function systemReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Read the saved preference; falls back to the OS default when absent,
 *  unreadable or corrupt (private mode, cleared storage, bad JSON). */
export function loadReadingComfort(): ReadingComfortPrefs {
  const fallback: ReadingComfortPrefs = {
    largeText: false,
    calmMotion: systemReducedMotion(),
  };
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      const { largeText, calmMotion } = parsed as Record<string, unknown>;
      return { largeText: largeText === true, calmMotion: calmMotion === true };
    }
  } catch {
    // Storage unavailable or corrupt — the OS-default fallback stands.
  }
  return fallback;
}

/** Persist the preference locally (best effort — never throws). */
export function saveReadingComfort(prefs: ReadingComfortPrefs): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable (private mode) — the session still applies it.
  }
}

/** Apply the preference as data attributes on `<html>` (no inline styles). */
export function applyReadingComfort(prefs: ReadingComfortPrefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.largeText) {
    root.dataset.largeText = "true";
  } else {
    delete root.dataset.largeText;
  }
  if (prefs.calmMotion) {
    root.dataset.calmMotion = "true";
  } else {
    delete root.dataset.calmMotion;
  }
}

/** Load + apply once at startup (client-only SPA: module scope, before
 *  the first render — no flash of the un-comforted layout). */
export function initReadingComfort(): void {
  applyReadingComfort(loadReadingComfort());
}