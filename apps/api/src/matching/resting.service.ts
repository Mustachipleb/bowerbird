import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import type { RestingRequest, RestingState } from "@bowerbird/contracts";
import { restingStateSchema } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { users } from "../db/schema.js";

/** Fixed resting periods in days (contracts `restingDurationSchema`). */
export const RESTING_DURATION_DAYS: Record<"1w" | "1m" | "3m", number> = {
  "1w": 7,
  "1m": 30,
  "3m": 90,
};

/**
 * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): a member-chosen
 * pause on daily introductions.
 *
 * Semantics — a pause on *new* introductions, nothing more:
 * - while a rest is active the member is not scheduled for daily sets and
 *   does not appear as a candidate for anyone (the generator filters both
 *   directions — resting is symmetric silence, not a badge);
 * - a rest is active while `resting_until` is in the future OR
 *   `resting_indefinitely` is set (the open-ended pause, product decision
 *   2026-12-28 — a rest with no end date, resumed only by the member);
 * - matches, conversations and pending interests from before the rest are
 *   untouched (resting never hides an existing relationship — that would
 *   be a different, darker promise);
 * - resuming clears both markers; an expired fixed marker reads as not
 *   resting.
 *
 * No metrics anywhere (spec §2.2): a rest is a timestamp or a boolean — no
 * duration counters, no history of rests, no "days rested".
 */
@Injectable()
export class RestingService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** User ids of members currently resting (fixed marker in the future, or open-ended). */
  async restingUserIds(now: Date = new Date()): Promise<Set<string>> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          or(gt(users.restingUntil, now), eq(users.restingIndefinitely, true)),
        ),
      );
    return new Set(rows.map((row) => row.id));
  }

  /** The member's own resting state (the account card + today's line). */
  async getState(userId: string): Promise<RestingState> {
    const [row] = await this.db
      .select({ restingUntil: users.restingUntil, restingIndefinitely: users.restingIndefinitely })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const until = row?.restingUntil ?? null;
    const fixed = until !== null && until.getTime() > Date.now();
    const resting = (row?.restingIndefinitely ?? false) || fixed;
    return restingStateSchema.parse({
      resting,
      // The wire never carries the indefinite marker: an open-ended rest is
      // { resting: true, restingUntil: null } — resting with no end date.
      restingUntil: fixed ? until.toISOString() : null,
    });
  }

  /** Start resting (fixed period or open-ended), or resume (clears both). */
  async setResting(userId: string, request: RestingRequest): Promise<RestingState> {
    if (request.action === "resume") {
      await this.db
        .update(users)
        .set({ restingUntil: null, restingIndefinitely: false })
        .where(eq(users.id, userId));
    } else if (request.duration === "indefinite") {
      await this.db
        .update(users)
        .set({ restingUntil: null, restingIndefinitely: true })
        .where(eq(users.id, userId));
    } else {
      const until = new Date(Date.now() + RESTING_DURATION_DAYS[request.duration] * 86_400_000);
      await this.db
        .update(users)
        .set({ restingUntil: until, restingIndefinitely: false })
        .where(eq(users.id, userId));
    }
    return this.getState(userId);
  }
}