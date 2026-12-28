import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull } from "drizzle-orm";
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
 * - while `resting_until` is in the future the member is not scheduled for
 *   daily sets and does not appear as a candidate for anyone (the generator
 *   filters both directions — resting is symmetric silence, not a badge);
 * - matches, conversations and pending interests from before the rest are
 *   untouched (resting never hides an existing relationship — that would
 *   be a different, darker promise);
 * - resuming clears the marker; expired markers read as not resting.
 *
 * No metrics anywhere (spec §2.2): the column is a single timestamp — no
 * duration counters, no history of rests, no "days rested".
 */
@Injectable()
export class RestingService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** User ids of members currently resting (marker in the future). */
  async restingUserIds(now: Date = new Date()): Promise<Set<string>> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(isNull(users.deletedAt), gt(users.restingUntil, now)));
    return new Set(rows.map((row) => row.id));
  }

  /** The member's own resting state (the account card + today's line). */
  async getState(userId: string): Promise<RestingState> {
    const [row] = await this.db
      .select({ restingUntil: users.restingUntil })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const until = row?.restingUntil ?? null;
    const resting = until !== null && until.getTime() > Date.now();
    return restingStateSchema.parse({
      resting,
      restingUntil: resting ? until.toISOString() : null,
    });
  }

  /** Start resting for a fixed period, or resume (clears the marker). */
  async setResting(userId: string, request: RestingRequest): Promise<RestingState> {
    if (request.action === "resume") {
      await this.db.update(users).set({ restingUntil: null }).where(eq(users.id, userId));
    } else {
      const until = new Date(Date.now() + RESTING_DURATION_DAYS[request.duration] * 86_400_000);
      await this.db.update(users).set({ restingUntil: until }).where(eq(users.id, userId));
    }
    return this.getState(userId);
  }
}