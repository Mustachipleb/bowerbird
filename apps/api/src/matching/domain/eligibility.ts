import type { Gender, RelationshipStyle } from "@bowerbird/contracts";

import { NOOP_SAFETY_GATE, type MemberDeclarations, type SafetyGate } from "./types.js";

/**
 * Layer-1 eligibility (spec §4.2): the mutual hard filters. Two rules
 * shape everything below:
 *
 * 1. **Mutual** — both people's constraints must pass (spec §4.2: "Both
 *    people's constraints must pass"). Every check runs in both directions.
 * 2. **Declared-only conflicts** — only a *positive declared conflict*
 *    excludes; an undeclared/empty preference is unconstrained (product
 *    decision 2026-12-26). The one exception: a declared age range rejects
 *    candidates with a *known* birth year outside it — an unknown birth
 *    year passes.
 *
 * No behavioural input exists here by construction: the domain only ever
 * compares declarations (spec §2.2). Receiving interest never affects
 * eligibility or exposure (spec §5) — nothing in this file is an input to
 * scheduling.
 */

/** Why a candidate was rejected — internal only, never sent to a client. */
export type RejectionReason =
  | "self"
  | "blocked"
  | "matched"
  | "interest_expressed"
  | "attraction"
  | "intent"
  | "relationship_style"
  | "children"
  | "smoking"
  | "faith"
  | "politics"
  | "age_range"
  | "language";

export interface EligibilityResult {
  eligible: boolean;
  /** First failing check (deterministic order); undefined when eligible. */
  reason?: RejectionReason;
}

/**
 * The resolved sets the filter needs. M3 passes empty sets (the safety gate
 * is a no-op until M5); the API layer resolves blocks/matches/interests
 * from the DB and hands them over, keeping this module pure.
 */
export interface EligibilityContext {
  viewerId: string;
  /** Candidates the viewer blocked, or who blocked the viewer (M5). */
  blocked?: ReadonlySet<string>;
  /** Candidates the viewer already matched (never re-introduced). */
  matched?: ReadonlySet<string>;
  /**
   * Candidates the viewer already said yes to (pending or matched) — the
   * one-interest-per-day rule makes same-day duplicates impossible anyway,
   * but a pending yes from an earlier day must not reappear either.
   */
  expressedInterestIn?: ReadonlySet<string>;
}

/** gender → attraction category (product decision 2026-12-26). */
const GENDER_CATEGORY: Record<
  Exclude<Gender, "undisclosed">,
  "women" | "men" | "nonbinary_people"
> = {
  woman: "women",
  man: "men",
  nonbinary: "nonbinary_people",
};

function genderCategory(gender: Gender | null): "women" | "men" | "nonbinary_people" | null {
  if (gender === null || gender === "undisclosed") return null;
  return GENDER_CATEGORY[gender];
}

/**
 * Attraction compatibility: reject only if BOTH sides are declared and
 * either person's gender category is not in the other's non-empty
 * attraction set. `undisclosed` gender or an empty attraction set is
 * unconstrained (product decision 2026-12-26).
 */
export function attractionCompatible(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): boolean {
  const viewerCategory = genderCategory(viewer.gender);
  const candidateCategory = genderCategory(candidate.gender);
  if (
    viewerCategory !== null &&
    candidate.attraction.length > 0 &&
    !candidate.attraction.includes(viewerCategory)
  ) {
    return false;
  }
  if (
    candidateCategory !== null &&
    viewer.attraction.length > 0 &&
    !viewer.attraction.includes(candidateCategory)
  ) {
    return false;
  }
  return true;
}

/**
 * Intent compatibility (product decision 2026-12-26): `relationship` only
 * with `relationship`, `friends` only with `friends`, `open_ended`
 * compatible with any declared intent; undeclared unconstrained.
 */
export function intentCompatible(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): boolean {
  const a = viewer.intent;
  const b = candidate.intent;
  if (a === null || b === null) return true;
  if (a === b) return true;
  return a === "open_ended" || b === "open_ended";
}

/**
 * Base relationship-style matrix (product decision 2026-12-26):
 * `monogamous` conflicts with `open`/`polyamorous`; `open` and
 * `polyamorous` are compatible; `exploring` is compatible with all;
 * undeclared unconstrained.
 */
export function styleMatrixCompatible(
  a: RelationshipStyle | null,
  b: RelationshipStyle | null,
): boolean {
  if (a === null || b === null) return true;
  if (a === "exploring" || b === "exploring") return true;
  const monogamousPair = a === "monogamous" && (b === "open" || b === "polyamorous");
  const otherMonogamousPair = b === "monogamous" && (a === "open" || a === "polyamorous");
  return !(monogamousPair || otherMonogamousPair);
}

/**
 * One person's style constraint against the other's declaration. The
 * dealbreaker requirement modifies the base matrix (product decision
 * 2026-12-26):
 * - `must_be_same`: both declared styles must be equal (an undeclared
 *   style passes by the undeclared rule);
 * - `compatible_enough` (or no requirement): the base matrix;
 * - `no_preference`: no extra constraint — the base matrix is skipped.
 */
export function styleConstraintPasses(
  requirement: "must_be_same" | "compatible_enough" | "no_preference" | undefined,
  ownStyle: RelationshipStyle | null,
  theirStyle: RelationshipStyle | null,
): boolean {
  if (requirement === "must_be_same") {
    if (ownStyle === null || theirStyle === null) return true;
    return ownStyle === theirStyle;
  }
  if (requirement === "no_preference") return true;
  // "compatible_enough" and "no declared requirement": the base matrix.
  return styleMatrixCompatible(ownStyle, theirStyle);
}

/**
 * Mutual dealbreakers (product decision 2026-12-26 matrix). Each topic
 * only ever rejects a *positive declared conflict*:
 * - children: `want` vs `dont_want` is the only conflict (`unsure` and
 *   undeclared never conflict);
 * - smoking: `partner: non_smoker_only` rejects a declared habit of
 *   `occasional`/`regular` (willingToQuit is never a hard filter);
 * - faith: `shares_my_faith` rejects a declared, different practice
 *   (`undisclosed` counts as unknown);
 * - politics: `shares_my_views` rejects a declared, different engagement
 *   (`undisclosed` counts as unknown).
 */
export function dealbreakersConflict(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): RejectionReason | null {
  const v = viewer.dealbreakers;
  const c = candidate.dealbreakers;

  // Children: want vs dont_want, both directions.
  const vChildren = v.children?.position;
  const cChildren = c.children?.position;
  if (
    (vChildren === "want" && cChildren === "dont_want") ||
    (vChildren === "dont_want" && cChildren === "want")
  ) {
    return "children";
  }

  // Smoking: a non-smoker-only partner rejects declared occasional/regular
  // habits — in both directions. willingToQuit is deliberately ignored.
  const vSmokingPartner = v.smoking?.partner;
  const cSmokingPartner = c.smoking?.partner;
  const cHabit = c.smoking?.habit;
  const vHabit = v.smoking?.habit;
  if (
    (vSmokingPartner === "non_smoker_only" && (cHabit === "occasional" || cHabit === "regular")) ||
    (cSmokingPartner === "non_smoker_only" && (vHabit === "occasional" || vHabit === "regular"))
  ) {
    return "smoking";
  }

  // Faith: shares_my_faith rejects a declared, different practice
  // (undisclosed is unknown — the undeclared rule).
  const vFaith = v.faith;
  const cFaith = c.faith;
  if (
    (vFaith?.partner === "shares_my_faith" &&
      cFaith !== undefined &&
      cFaith.practice !== "undisclosed" &&
      vFaith.practice !== "undisclosed" &&
      cFaith.practice !== vFaith.practice) ||
    (cFaith?.partner === "shares_my_faith" &&
      vFaith !== undefined &&
      vFaith.practice !== "undisclosed" &&
      cFaith.practice !== "undisclosed" &&
      vFaith.practice !== cFaith.practice)
  ) {
    return "faith";
  }

  // Politics: shares_my_views rejects a declared, different engagement.
  const vPolitics = v.politics;
  const cPolitics = c.politics;
  if (
    (vPolitics?.partner === "shares_my_views" &&
      cPolitics !== undefined &&
      cPolitics.engagement !== "undisclosed" &&
      vPolitics.engagement !== "undisclosed" &&
      cPolitics.engagement !== vPolitics.engagement) ||
    (cPolitics?.partner === "shares_my_views" &&
      vPolitics !== undefined &&
      vPolitics.engagement !== "undisclosed" &&
      cPolitics.engagement !== "undisclosed" &&
      vPolitics.engagement !== cPolitics.engagement)
  ) {
    return "politics";
  }

  return null;
}

/**
 * Mutual age ranges: a member with a declared range only rejects a
 * candidate with a KNOWN birth year outside it (product decision 2026-12-26
 * — the exception to the undeclared rule). Age is derived from the birth
 * year at evaluation time, same as the contract's 18+ bound.
 */
export function ageRangeCompatible(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
  currentYear: number,
): boolean {
  const candidateAge = candidate.birthYear !== null ? currentYear - candidate.birthYear : null;
  if (candidateAge !== null) {
    if (viewer.ageRangeMin !== null && candidateAge < viewer.ageRangeMin) return false;
    if (viewer.ageRangeMax !== null && candidateAge > viewer.ageRangeMax) return false;
  }
  const viewerAge = viewer.birthYear !== null ? currentYear - viewer.birthYear : null;
  if (viewerAge !== null) {
    if (candidate.ageRangeMin !== null && viewerAge < candidate.ageRangeMin) return false;
    if (candidate.ageRangeMax !== null && viewerAge > candidate.ageRangeMax) return false;
  }
  return true;
}

/**
 * The languages two members can actually converse in: declared languages,
 * or — when undeclared (`[]`) — the account locale as a single declared
 * language (product decision 2026-12-26). Never inferred from behaviour.
 */
export function effectiveLanguages(member: MemberDeclarations): readonly string[] {
  return member.languages.length > 0 ? member.languages : [member.locale];
}

/** Eligibility requires at least one mutually shared language. */
export function languagesCompatible(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
): boolean {
  const mine = new Set(effectiveLanguages(viewer));
  for (const language of effectiveLanguages(candidate)) {
    if (mine.has(language)) return true;
  }
  return false;
}

/**
 * The full mutual eligibility filter, in a deterministic order (first
 * failing check wins — tests rely on it). `currentYear` is passed in so
 * the function stays pure (no clock reads).
 */
export function evaluateEligibility(
  viewer: MemberDeclarations,
  candidate: MemberDeclarations,
  context: EligibilityContext,
  currentYear: number,
  safety: SafetyGate = NOOP_SAFETY_GATE,
): EligibilityResult {
  if (candidate.userId === context.viewerId) return { eligible: false, reason: "self" };
  if (context.blocked?.has(candidate.userId) === true) {
    return { eligible: false, reason: "blocked" };
  }
  if (safety.isBlocked(context.viewerId, candidate.userId)) {
    return { eligible: false, reason: "blocked" };
  }
  if (
    context.matched?.has(candidate.userId) === true ||
    safety.isMatched(context.viewerId, candidate.userId)
  ) {
    return { eligible: false, reason: "matched" };
  }
  if (context.expressedInterestIn?.has(candidate.userId) === true) {
    return { eligible: false, reason: "interest_expressed" };
  }
  if (!attractionCompatible(viewer, candidate)) return { eligible: false, reason: "attraction" };
  if (!intentCompatible(viewer, candidate)) return { eligible: false, reason: "intent" };
  if (
    !styleConstraintPasses(
      viewer.dealbreakers.relationshipStyle?.requirement,
      viewer.relationshipStyle,
      candidate.relationshipStyle,
    )
  ) {
    return { eligible: false, reason: "relationship_style" };
  }
  if (
    !styleConstraintPasses(
      candidate.dealbreakers.relationshipStyle?.requirement,
      candidate.relationshipStyle,
      viewer.relationshipStyle,
    )
  ) {
    return { eligible: false, reason: "relationship_style" };
  }
  const dealbreaker = dealbreakersConflict(viewer, candidate);
  if (dealbreaker !== null) return { eligible: false, reason: dealbreaker };
  if (!ageRangeCompatible(viewer, candidate, currentYear)) {
    return { eligible: false, reason: "age_range" };
  }
  if (!languagesCompatible(viewer, candidate)) return { eligible: false, reason: "language" };
  return { eligible: true };
}
