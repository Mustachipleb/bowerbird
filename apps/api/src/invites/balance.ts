/**
 * Invite budget (spec §3.1, decided): every member in good standing gets
 * **2 invites per month, banked up to a cap of 5** — replenished by time and
 * standing only, never by activity, likes or contribution.
 *
 * This is a pure, deterministic function so the fairness/correctness
 * properties are unit-testable without a database:
 *
 *   available = paused ? 0
 *             : max(0, min(cap, wholeMonthsElapsed * perMonth) - issued)
 *
 * Genesis/admin-seeded codes are not charged to any member (created_by_id is
 * null) and never appear here.
 */

export const DEFAULT_INVITES_PER_MONTH = 2;
export const DEFAULT_INVITE_CAP = 5;

export interface InviteBudgetInput {
  /** When the member's account was created. */
  createdAt: Date;
  /** Invites this member has created from their budget (all time). */
  issued: number;
  /** Trust & safety pause (spec §3.1 — e.g. invitee banned for serious abuse). */
  paused: boolean;
  now?: Date;
  perMonth?: number;
  cap?: number;
}

/** Add n months, clamping the day (31 Jan + 1 month → 28/29 Feb, not 3 Mar). */
export function addMonthsClamped(date: Date, n: number): Date {
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
  const daysInTargetMonth = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(
      first.getUTCFullYear(),
      first.getUTCMonth(),
      Math.min(date.getUTCDate(), daysInTargetMonth),
    ),
  );
}

/** Whole calendar months elapsed from `from` to `to` (0 when `to` ≤ `from`). */
export function wholeMonthsBetween(from: Date, to: Date): number {
  if (to.getTime() <= from.getTime()) return 0;
  let months = 0;
  let cursor = from;
  for (;;) {
    const next = addMonthsClamped(cursor, 1);
    if (next.getTime() > to.getTime()) return months;
    months += 1;
    cursor = next;
  }
}

/** Invites currently available to a member (see rules above). */
export function availableInvites(input: InviteBudgetInput): number {
  const perMonth = input.perMonth ?? DEFAULT_INVITES_PER_MONTH;
  const cap = input.cap ?? DEFAULT_INVITE_CAP;
  if (input.paused) return 0;
  const now = input.now ?? new Date();
  const earned = Math.min(cap, wholeMonthsBetween(input.createdAt, now) * perMonth);
  return Math.max(0, earned - input.issued);
}
