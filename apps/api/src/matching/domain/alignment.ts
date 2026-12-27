import type { Intent, WhyBullet } from "@bowerbird/contracts";

import { effectiveLanguages } from "./eligibility.js";
import type { MemberDeclarations } from "./types.js";

/**
 * Layer-2 alignment (spec §4.2): the operational definition of "values,
 * intent, pace" — and the generator for the "why you're seeing them"
 * bullets (spec §4.3).
 *
 * Anti-gamification guardrails (spec §4.2):
 * - The band is an INTERNAL bucket for the scheduler's randomisation. It
 *   is never a percentage, never a score on a card, never a completion
 *   metric — the wire protocol ({@link WhyBullet}) carries concrete shared
 *   declarations and nothing else.
 * - Bands bucket and randomise; they never rank by popularity or
 *   engagement (no such input exists — declarations only).
 *
 * The formula (product decision 2026-12-26, TODO P1-2) — exact and
 * deterministic:
 *
 *     sharedValuesCount = |values(viewer) ∩ values(candidate)|   (0..5)
 *     sharedIntent      = both declared intent AND equal         (0 or 1)
 *     sharedPaceCount   = pace dimensions both declared AND
 *                         compatible (equal, or one side is the
 *                         "depends"/"either" value)              (0..3)
 *
 *     alignmentScore = sharedValuesCount + sharedIntent + sharedPaceCount
 *
 *     band: alignmentScore >= 4 → "high"
 *          alignmentScore >= 2 → "medium"
 *          otherwise           → "low"
 *
 * `sharedIntent` is deliberately strict (equal declarations only):
 * `open_ended` vs `relationship` is *compatible* (eligibility) but not
 * *shared* — the explanation must only claim what both members actually
 * declared (truthfulness, TODO P1-2).
 */

export type AlignmentBand = "high" | "medium" | "low";

export interface SharedDeclarations {
  /** Intersection of the two value picks, in the viewer's order. */
  sharedValues: string[];
  /** Both declared the same intent (strict — see formula above). */
  sharedIntent: boolean;
  /** The shared intent value, when {@link SharedDeclarations.sharedIntent}. */
  intent?: Intent;
  /** First shared language in canonical order (nl, fr, en), if any. */
  sharedLanguage: string | null;
  /** Pace dimensions both declared and compatible (0..3). */
  sharedPaceCount: number;
}

export interface Alignment {
  band: AlignmentBand;
  shared: SharedDeclarations;
}

/** Canonical language order — deterministic bullet params. */
const LANGUAGE_ORDER = ["nl", "fr", "en"] as const;

/** Pace values that are compatible with anything they meet. */
const PACE_UNIVERSALS: Record<string, string> = {
  messagingRhythm: "depends",
  dateStyle: "either",
};

function valueIntersection(viewer: MemberDeclarations, candidate: MemberDeclarations): string[] {
  const theirs = new Set(candidate.questionnaire.values ?? []);
  return (viewer.questionnaire.values ?? []).filter((value) => theirs.has(value));
}

function sharedIntentOf(viewer: MemberDeclarations, candidate: MemberDeclarations): boolean {
  return viewer.intent !== null && candidate.intent !== null && viewer.intent === candidate.intent;
}

function sharedPaceCountOf(viewer: MemberDeclarations, candidate: MemberDeclarations): number {
  const mine = viewer.questionnaire.paceCard ?? {};
  const theirs = candidate.questionnaire.paceCard ?? {};
  let count = 0;
  for (const dimension of ["meetingPace", "messagingRhythm", "dateStyle"] as const) {
    const a = mine[dimension];
    const b = theirs[dimension];
    if (a === undefined || b === undefined) continue; // undeclared = unconstrained
    if (a === b) {
      count += 1;
      continue;
    }
    const universal = PACE_UNIVERSALS[dimension];
    if (universal !== undefined && (a === universal || b === universal)) count += 1;
  }
  return count;
}

/**
 * The internal alignment band + the shared declarations behind it. Pure:
 * same declarations in, same band out (TODO P1-2 determinism).
 */
export function computeAlignment(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): Alignment {
  const sharedValues = valueIntersection(viewer, candidate);
  const sharedIntent = sharedIntentOf(viewer, candidate);
  const sharedPaceCount = sharedPaceCountOf(viewer, candidate);
  const sharedLanguage = firstSharedLanguage(viewer, candidate);

  const score = sharedValues.length + (sharedIntent ? 1 : 0) + sharedPaceCount;
  const band: AlignmentBand = score >= 4 ? "high" : score >= 2 ? "medium" : "low";

  return {
    band,
    shared: {
      sharedValues,
      sharedIntent,
      intent: sharedIntent ? (viewer.intent ?? undefined) : undefined,
      sharedLanguage,
      sharedPaceCount,
    },
  };
}

function firstSharedLanguage(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): string | null {
  const theirs = new Set(effectiveLanguages(candidate));
  for (const language of LANGUAGE_ORDER) {
    if (effectiveLanguages(viewer).includes(language) && theirs.has(language)) return language;
  }
  return null;
}

/**
 * Normalise a coarse city for the same-city band: trim + case-fold +
 * collapse whitespace (product decision 2026-12-26). Never precise
 * geolocation; the band is explanation metadata, not a hard filter.
 */
export function normalizeCity(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The "why you're seeing them" bullets (spec §4.3) — concrete shared
 * declarations only, never a score. Ordered: intent, values, language,
 * location band. Every eligible pair shares a language (eligibility
 * requires it), so the list is never empty for an eligible pair — the
 * daily-set schema's min-1 bullet holds by construction.
 */
export function explainAlignment(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): WhyBullet[] {
  const { shared } = computeAlignment(viewer, candidate);
  const bullets: WhyBullet[] = [];

  if (shared.sharedIntent && shared.intent !== undefined) {
    bullets.push({ key: "sharedIntent", params: { intent: shared.intent } });
  }
  if (shared.sharedValues.length > 0) {
    bullets.push({ key: "sharedValues", params: { values: shared.sharedValues } });
  }
  if (shared.sharedLanguage !== null) {
    bullets.push({ key: "sharedLanguage", params: { language: shared.sharedLanguage } });
  }

  // Location band: same city only when both declared the same normalised
  // city; "elsewhere in Belgium" only when both declared (differently).
  // An undeclared city claims nothing (truthfulness).
  if (viewer.city !== null && candidate.city !== null) {
    if (normalizeCity(viewer.city) === normalizeCity(candidate.city)) {
      bullets.push({ key: "sameCity", params: { city: candidate.city } });
    } else {
      bullets.push({ key: "elsewhereInBelgium", params: {} });
    }
  }

  return bullets;
}
