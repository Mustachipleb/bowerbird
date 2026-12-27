import type {
  Attraction,
  Dealbreakers,
  Gender,
  Intent,
  Language,
  Locale,
  Questionnaire,
  RelationshipStyle,
} from "@bowerbird/contracts";

/**
 * The matching domain (M3, spec §4.2/§4.3/§5) — pure functions only: no
 * Nest, no DB, no clocks beyond what callers pass in. Everything the
 * domain knows about a member is a **declaration** they made on their bower
 * (spec §2.2: declared-only matching, nothing behavioural). The API layer
 * (P1-3) loads these shapes from Postgres; the scheduler and eligibility
 * filter never touch storage.
 *
 * Conventions:
 * - `null`/`[]`/absent means **undeclared** — and undeclared is
 *   unconstrained (the only exclusion rule is a positive declared
 *   conflict, product decision 2026-12-26).
 * - Enum values are the contract enums; the domain re-validates nothing
 *   (contracts validated at the boundary), it only compares.
 */

/** One member's declarations, as far as matching is concerned. */
export interface MemberDeclarations {
  userId: string;
  /** Account locale (`users.locale`) — the language fallback when none declared. */
  locale: Locale;
  gender: Gender | null;
  /** Empty set = unconstrained (product decision 2026-12-26). */
  attraction: Attraction[];
  intent: Intent | null;
  relationshipStyle: RelationshipStyle | null;
  /** Declaration data for mutual age ranges — never used for anything else. */
  birthYear: number | null;
  ageRangeMin: number | null;
  ageRangeMax: number | null;
  /** Coarse, self-declared; explanation metadata only, never a hard filter. */
  city: string | null;
  /** Spoken languages; `[]` = undeclared → falls back to `locale`. */
  languages: Language[];
  questionnaire: Questionnaire;
  dealbreakers: Dealbreakers;
}

/** A candidate as the scheduler sees it: identity + exposure state only. */
export interface CandidateExposure {
  candidateId: string;
  /** All-time rows in `daily_introductions` — never an engagement input. */
  allTimeCount: number;
  /** Europe/Brussels day of the last introduction, or null if never shown. */
  lastShownDay: string | null;
}

/**
 * Safety gate (TODO P1-2): a pure-domain hook that ships as a no-op — the
 * resolved sets (blocks/matches, M5 via `SafetyService`) arrive through
 * `EligibilityContext` instead, keeping the domain pure with no DB.
 */
export interface SafetyGate {
  /** True when the viewer has blocked the candidate (or vice versa). */
  isBlocked(viewerId: string, candidateId: string): boolean;
  /** True when the two members already matched (never re-introduced). */
  isMatched(viewerId: string, candidateId: string): boolean;
}

/** The no-op gate; the API layer passes the resolved blocked/matched sets. */
export const NOOP_SAFETY_GATE: SafetyGate = {
  isBlocked: () => false,
  isMatched: () => false,
};
