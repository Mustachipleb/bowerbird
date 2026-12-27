import { INTEREST_TTL_DAYS } from "@bowerbird/contracts";

/**
 * The interest round (spec §4.3, product decision 2026-12-26) — the pure
 * rules the API layer (P1-3) enforces inside its transaction.
 *
 * Bilateral opt-in, "yes" only: there is no "pass" and no rejection, so
 * nothing here can leak who declined. The DB carries the hard guarantees
 * (unique from+day = one outgoing interest per member per Europe/Brussels
 * day; `interests` has no status column — a row's existence IS the yes).
 * This module owns the derivable semantics:
 *
 * - a pending interest expires after {@link INTEREST_TTL_DAYS} days;
 * - a reciprocal yes while pending forms a match;
 * - expiry without a match is a neutral closure ("no match this round")
 *   shown to the sender only;
 * - receiving interest never changes the recipient's exposure ordering
 *   (spec §5) — nothing here feeds the scheduler.
 */

/** Interest expiry after `INTEREST_TTL_DAYS` days from creation. */
export function expiryFor(createdAt: Date, ttlDays: number = INTEREST_TTL_DAYS): Date {
  return new Date(createdAt.getTime() + ttlDays * 86_400_000);
}

export type InterestState = "pending" | "matched" | "closed";

/**
 * Derive one interest's state at evaluation time. `matchId` is set when a
 * reciprocal yes formed a match (the DB outcome link); `now` is passed in
 * so the function stays pure.
 */
export function interestState(
  interest: { matchId: string | null; expiresAt: Date },
  now: Date,
): InterestState {
  if (interest.matchId !== null) return "matched";
  return interest.expiresAt.getTime() > now.getTime() ? "pending" : "closed";
}

/**
 * Can the sender express interest in this candidate today? The day
 * constraint is DB-enforced (unique from+day); this is the pure check the
 * API runs first, and the candidate must be in today's set (the API
 * verifies that against `daily_introductions`).
 */
export function canExpressInterestToday(state: {
  /** True when the sender already has an interest row for today. */
  alreadySentToday: boolean;
  /** True when the sender already expressed interest in this candidate. */
  alreadyInterestedInCandidate: boolean;
}): boolean {
  return !state.alreadySentToday && !state.alreadyInterestedInCandidate;
}

/**
 * Does a reciprocal interest exist? `true` only when the candidate said
 * yes to the sender while the sender's interest was still pending — the
 * API creates the match in that case, silently for everyone else.
 */
export function formsMatch(
  senderInterestPending: boolean,
  reciprocalInterestExists: boolean,
): boolean {
  return senderInterestPending && reciprocalInterestExists;
}
