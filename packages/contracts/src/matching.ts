import { z } from "zod";

import { genderSchema, languageSchema } from "./profile.js";

/**
 * Matching contracts (M3 — spec §4.2 eligibility/alignment, §4.3 daily
 * introductions, §5 structural fairness).
 *
 * Hard rules encoded here:
 * - Declared-only: every field is something a member explicitly declared.
 *   Nothing behavioural is collected, stored or sent (spec §2.2) — there is
 *   deliberately no exposure count, like-count or ranking field anywhere in
 *   this file.
 * - No compatibility percentage or score (spec §4.2 anti-gamification):
 *   introductions carry *why bullets* — concrete shared declarations the
 *   member can verify — never a number.
 * - Bilateral opt-in (spec §2/§5): interest is only ever "yes"
 *   ({@link interestAcceptedSchema} confirms acceptance, nothing more); no
 *   rejection info exists in the protocol, so there is nothing to leak.
 * - Privacy floor for the introduction view: {@link
 *   introductionCandidateSchema} is the ONLY shape the API may send about
 *   another member — no email, no dealbreakers, no raw questionnaire
 *   values, no exposure counts.
 */

// --- shared constants (single source for API job, contracts and web) -----------

/** Daily set size: target 5, clamp 3..5; fewer eligible → show all (never pad). */
export const DAILY_SET_SIZE_MIN = 3;
export const DAILY_SET_SIZE_MAX = 5;
export const DAILY_SET_SIZE_DEFAULT = 5;

/** A pending interest expires after this many days (configurable, TODO P1-3). */
export const INTEREST_TTL_DAYS = 7;

/**
 * "Recently shown" exclusion window (days). A candidate shown in the last
 * window is not re-shown while unseen eligible candidates exist (fair
 * exposure, TODO P1-2); beyond the window they may reappear. Documented
 * constant — not user-facing, never a metric.
 */
export const RECENTLY_SHOWN_WINDOW_DAYS = 14;

// --- the introduction candidate view (privacy floor) ----------------------------

/**
 * What one member may see about another in a daily set or a match: the
 * declarations that explain the introduction, and nothing else. Dealbreakers
 * and raw questionnaire values stay private (they are boundaries, not
 * conversation openers); email never leaves the account. Photos are
 * referenced by id and served through the authenticated photo endpoint only
 * to members whose current introductions/matches include the owner.
 */
export const introductionCandidateSchema = z.object({
  userId: z.uuid(),
  gender: genderSchema.nullable(),
  pronouns: z.string().nullable(),
  birthYear: z.number().int().nullable(),
  city: z.string().nullable(),
  bio: z.string().nullable(),
  /** Always an array; `[]` means undeclared (matching falls back to locale). */
  languages: z.array(languageSchema),
  photoIds: z.array(z.uuid()),
});

export type IntroductionCandidate = z.infer<typeof introductionCandidateSchema>;

// --- why bullets (explanations, never scores — spec §2.2/§4.2) ------------------

/**
 * The stable keys of "why you're seeing them". Each bullet names a concrete
 * shared declaration; the web renders it localized from `key` + `params`.
 * There is no score, rank or band value in this protocol — bands are an
 * internal scheduler input only and never cross the API boundary.
 */
export const WHY_BULLET_KEYS = [
  "sharedIntent",
  "sharedValues",
  "sharedLanguage",
  "sameCity",
  "elsewhereInBelgium",
] as const;

export const whyBulletKeySchema = z.enum(WHY_BULLET_KEYS);
export type WhyBulletKey = (typeof WHY_BULLET_KEYS)[number];

/**
 * `params` carries the primitives that fill localized templates — e.g.
 * `sharedIntent: { intent }`, `sharedValues: { values: string[] }`,
 * `sharedLanguage: { language }`, `sameCity: { city }`. Values are plain
 * declarations the candidate already sees on their own bower or in the
 * bullet itself; nothing derived or scored.
 */
export const whyBulletSchema = z.object({
  key: whyBulletKeySchema,
  params: z.record(z.string(), z.union([z.string(), z.number(), z.string().array()])).optional(),
});

export type WhyBullet = z.infer<typeof whyBulletSchema>;

// --- the daily set (spec §4.3) ---------------------------------------------------

/**
 * Round outcomes. "matched" carries the match id (both said yes); "closed"
 * is the neutral end of a round — the sender's interest expired without a
 * match. Neither ever reveals who declined, and "closed" is shown to the
 * sender only, as neutral copy ("no match this round").
 */
export const roundOutcomeSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("matched"), matchId: z.uuid() }),
  z.object({ outcome: z.literal("closed"), matchId: z.null() }),
]);
export type RoundOutcome = z.infer<typeof roundOutcomeSchema>;

/**
 * `GET /api/me/introductions/today` — the member's set for one
 * Europe/Brussels calendar day:
 * - `introductions`: 3–5 candidate views + why bullets (fewer only when the
 *   eligible pool is smaller — never padded, never faked);
 * - `outgoingInterestUsed`: today's single "yes" is already spent;
 * - `pendingInterest`: a "yes" sent earlier that is still pending, with its
 *   expiry (the sender knows; recipients are never told);
 * - `closure`: the most recent resolved round's outcome, or null — the
 *   neutral "no match this round" the UI may show after expiry.
 */
export const dailySetSchema = z.object({
  date: z.iso.date(),
  introductions: z.array(
    z.object({
      candidate: introductionCandidateSchema,
      why: z.array(whyBulletSchema).min(1),
    }),
  ),
  outgoingInterestUsed: z.boolean(),
  pendingInterest: z.object({ expiresAt: z.iso.datetime() }).nullable(),
  closure: roundOutcomeSchema.nullable(),
  /**
   * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): the viewer is
   * resting AND today's set is empty — the UI shows one calm line instead
   * of the composed empty day. When a set generated before resting still
   * exists it is shown (what was shown stays shown) and this is false.
   */
  resting: z.boolean(),
});

export type DailySet = z.infer<typeof dailySetSchema>;

// --- resting mode (IDEAS.MD idea 6, approved 2026-12-28) ------------------------

/**
 * Resting periods. Deliberately a small enum — no arbitrary dates, no
 * countdown, no "days rested" metric (spec §2.2): resting is a pause, not
 * a streak in reverse. `"indefinite"` is the open-ended pause — a rest with
 * no end date at all, resumed only by the member (product decision
 * 2026-12-28: an indefinite pause is a legitimate state, and choosing it
 * surfaces the one calm question — "would you rather delete your account
 * instead?" — nowhere else in the product).
 */
export const restingDurationSchema = z.enum(["1w", "1m", "3m", "indefinite"]);
export type RestingDuration = z.infer<typeof restingDurationSchema>;

/**
 * `GET /api/me/resting` — the viewer's own resting state.
 *
 * The wire never carries an "indefinite" marker of its own: an open-ended
 * rest is `{ resting: true, restingUntil: null }` — resting, with no end
 * date. Not resting (never rested, resumed, or expired) is
 * `{ resting: false, restingUntil: null }`; a fixed rest carries its end.
 */
export const restingStateSchema = z.object({
  resting: z.boolean(),
  /** When a fixed rest ends; null when not resting OR resting indefinitely. */
  restingUntil: z.iso.datetime().nullable(),
});
export type RestingState = z.infer<typeof restingStateSchema>;

/**
 * `PUT /api/me/resting` — start resting (fixed period or indefinite), or
 * resume. Both directions are always available; resuming clears the marker.
 */
export const restingRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rest"), duration: restingDurationSchema }),
  z.object({ action: z.literal("resume") }),
]);
export type RestingRequest = z.infer<typeof restingRequestSchema>;

// --- interest (bilateral opt-in: "yes" only — spec §2/§4.3) ----------------------

/**
 * `POST /api/me/interests { toUserId }`. The recipient must be in the
 * sender's current daily set; at most one outgoing interest per member per
 * Europe/Brussels day (DB-enforced). There is no "pass" — interest is only
 * ever yes (spec §4.3).
 */
export const interestRequestSchema = z.object({
  toUserId: z.uuid(),
});

export type InterestRequest = z.infer<typeof interestRequestSchema>;

/**
 * The only success response: acceptance of the request. The response is
 * identical whether or not the recipient has seen the sender today, and
 * carries no information about the recipient's state — no leakage of
 * pending interests (TODO P1-3). A reciprocal yes turns this into a match
 * silently; a non-match resolves to closure after expiry.
 */
export const interestAcceptedSchema = z.object({
  accepted: z.literal(true),
});

export type InterestAccepted = z.infer<typeof interestAcceptedSchema>;

// --- matches ---------------------------------------------------------------------

/**
 * A formed match (both said yes). `withUser` uses the same privacy floor as
 * introductions. Conversations build on this in M4; M3 ships the match view
 * only — `status` exists so M4/M5 can close a match without a migration.
 */
export const matchSchema = z.object({
  id: z.uuid(),
  status: z.enum(["active"]),
  matchedAt: z.iso.datetime(),
  withUser: introductionCandidateSchema,
});

export type Match = z.infer<typeof matchSchema>;

export const matchListSchema = z.object({
  matches: z.array(matchSchema),
});

export type MatchList = z.infer<typeof matchListSchema>;

// --- introduction history (neutral closures, never who declined) ------------------

/**
 * One resolved round: the day it closed and its outcome. `matched` entries
 * carry the match id so the UI can link toward the conversation (M4);
 * `closed` entries carry nothing else — no counterpart, no reason, no blame
 * (spec §4.3: "if not, nothing is revealed to either side"). Mirrors
 * {@link roundOutcomeSchema} with the date added (zod unions are not
 * extensible, hence the duplication).
 */
export const historyEntrySchema = z.discriminatedUnion("outcome", [
  z.object({ date: z.iso.date(), outcome: z.literal("matched"), matchId: z.uuid() }),
  z.object({ date: z.iso.date(), outcome: z.literal("closed"), matchId: z.null() }),
]);

export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/**
 * `GET /api/me/introductions/history` — the member's own round history,
 * newest first. Deliberately small: it exists so the "no match this round"
 * closure and match links have a durable source, not as a feed.
 */
export const introductionHistorySchema = z.object({
  entries: z.array(historyEntrySchema),
});

export type IntroductionHistory = z.infer<typeof introductionHistorySchema>;
