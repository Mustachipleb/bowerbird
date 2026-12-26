/**
 * Invite budget (spec §3.1, decided): every member in good standing gets
 * **2 invites per month, banked up to a cap of 5** — replenished by time and
 * standing only, never by activity, likes or contribution.
 *
 * The cap applies to the **banked balance**, not to lifetime earnings (audit
 * F1): a member who issues steadily keeps receiving their monthly accrual
 * forever, while an unused bank simply stops growing at the cap. The old
 * formula (`min(cap, monthsElapsed * perMonth) - issued`) capped cumulative
 * *earnings* at 5, which permanently locked out anyone who ever spent 5
 * invites — contradicting "replenished by time and standing only".
 *
 * This is a pure, deterministic time simulation so the fairness/correctness
 * properties are unit-testable without a database:
 *
 *   - the bank starts at 0 at `createdAt`;
 *   - each whole-month anniversary adds `perMonth`, clamped to `cap`;
 *   - each issued invite (by its creation timestamp, in any input order)
 *     draws the bank down by 1 at its issuance time;
 *   - accruals whose anniversary is ≤ a drawdown time are applied before
 *     that drawdown;
 *   - the bank never goes negative (over-issuance — which the API prevents —
 *     empties it rather than eating future accruals);
 *   - `paused` (trust & safety) zeroes availability (issued codes stay valid).
 *
 *   available(t) = paused ? 0 : bank(t)
 *
 * Genesis/admin-seeded codes are not charged to any member (created_by_id is
 * null) and never appear here.
 */

export const DEFAULT_INVITES_PER_MONTH = 2;
export const DEFAULT_INVITE_CAP = 5;

export interface InviteBudgetInput {
  /** When the member's account was created (accruals start one month after). */
  createdAt: Date;
  /** Creation timestamps of invites drawn from this member's budget (any order). */
  issuances: readonly Date[];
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

  let bank = 0;
  let nextAnniversary = addMonthsClamped(input.createdAt, 1);
  const issuances = [...input.issuances].sort((a, b) => a.getTime() - b.getTime());

  for (const issuedAt of issuances) {
    // Accrue everything earned up to (and including) this issuance instant,
    // then draw the bank down by one.
    while (nextAnniversary.getTime() <= issuedAt.getTime()) {
      bank = Math.min(cap, bank + perMonth);
      nextAnniversary = addMonthsClamped(nextAnniversary, 1);
    }
    bank = Math.max(0, bank - 1);
  }

  // Accrue everything earned up to `now`.
  while (nextAnniversary.getTime() <= now.getTime()) {
    bank = Math.min(cap, bank + perMonth);
    nextAnniversary = addMonthsClamped(nextAnniversary, 1);
  }
  return bank;
}