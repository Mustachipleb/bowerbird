import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import {
  ErrorCodes,
  INTEREST_TTL_DAYS as DEFAULT_INTEREST_TTL_DAYS,
  interestAcceptedSchema,
  introductionHistorySchema,
  matchListSchema,
  type HistoryEntry,
  type InterestAccepted,
  type IntroductionCandidate,
  type IntroductionHistory,
  type MatchList,
} from "@bowerbird/contracts";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { MemberDirectoryService } from "../members/member-directory.service.js";
import { ConversationsService } from "../conversations/conversations.service.js";
import { SafetyService } from "../trust/safety.service.js";
import { dailyIntroductions, interests, matches, users } from "../db/schema.js";

import { brusselsDay } from "./brussels-day.js";
import { DailySetsService } from "./daily-sets.service.js";

/**
 * Interest rounds (M3, spec §4.3): "yes" only, one outgoing per member per
 * Europe/Brussels day (DB-unique), 7-day pending window, silent bilateral
 * opt-in.
 *
 * The hard guarantees live in the DB (unique from+day; ordered-pair unique
 * match). This service enforces the product semantics around them:
 *
 * - the recipient must be in the sender's current daily set — interest is
 *   only ever expressed about someone the sender was actually shown;
 * - a reciprocal pending yes forms the match inside the same transaction
 *   (an advisory xact lock on the pair makes concurrent reciprocal "yes"
 *   exact — see {@link expressInterest});
 * - every failure envelope is generic: no rejection, no recipient state,
 *   no account enumeration (spec §4.3: "nothing is revealed to either
 *   side" beyond the match itself).
 *
 * Closure is **derived, never scheduled**: a pending round whose expiry has
 * passed is a neutral "closed" entry in the sender's own history — no job
 * mutates rows, and the recipient is never told anything.
 */
@Injectable()
export class InterestsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    @Inject(DailySetsService) private readonly dailySets: DailySetsService,
    @Inject(MemberDirectoryService) private readonly members: MemberDirectoryService,
    @Inject(ConversationsService) private readonly conversations: ConversationsService,
    @Inject(SafetyService) private readonly safety: SafetyService,
  ) {}

  /** The configured pending-interest lifetime (product decision: 7 days). */
  get ttlDays(): number {
    return this.config.get("INTEREST_TTL_DAYS", { infer: true }) ?? DEFAULT_INTEREST_TTL_DAYS;
  }

  /**
   * Express interest ("yes") in a candidate from today's set.
   *
   * Returns the generic acceptance — identical whether or not the recipient
   * has seen the sender, and carrying no information about the recipient's
   * state (no leakage of pending interests, TODO P1-3). A reciprocal yes
   * turns this into a match silently; a non-match resolves to closure after
   * expiry (see {@link history}).
   */
  async expressInterest(
    fromUserId: string,
    toUserId: string,
    day: string,
    now: Date = new Date(),
  ): Promise<InterestAccepted> {
    if (fromUserId === toUserId) {
      throw new BadRequestException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: "You cannot express interest in yourself",
      });
    }

    // Did this round form the match? Set inside the transaction; the
    // opt-in "new match" email (default off) goes out after commit.
    let matchFormed = false;

    // Ordered pair (user_low < user_high) — deterministic outside the tx so
    // the post-commit notification can use it too.
    const [low, high] = fromUserId < toUserId ? [fromUserId, toUserId] : [toUserId, fromUserId];

    await this.db.transaction(async (tx) => {
      // Serialise concurrent reciprocal interests for this pair: with a
      // plain snapshot read, two simultaneous "yes" transactions could each
      // miss the other's uncommitted insert and form no match at all. The
      // advisory xact lock (released at commit/rollback) makes the pair's
      // rounds strictly sequential.
      const pairKey = `${low}:${high}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${pairKey}))`);

      // 1. Recipient exists and is active — one generic envelope for
      //    "unknown", "erased", "suspended/banned" (M5) and "not in your
      //    set": no enumeration.
      const [recipient] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, toUserId),
            isNull(users.deletedAt),
            isNull(users.suspendedAt),
            isNull(users.bannedAt),
          ),
        )
        .limit(1);
      if (recipient === undefined) {
        throw new NotFoundException({
          code: ErrorCodes.NOT_FOUND,
          message: "This member is not in your introductions today",
        });
      }

      // 1b. M5: blocked in either direction? The graceful absence — the
      //     same 404 envelope as "not in your set" (the block is never
      //     revealed, and a blocked pair can never form a match).
      if (await this.safety.isBlockedBetween(fromUserId, toUserId)) {
        throw new NotFoundException({
          code: ErrorCodes.NOT_FOUND,
          message: "This member is not in your introductions today",
        });
      }

      // 2. The recipient is in the sender's set for this day (the contract's
      //    precondition — interest is only ever expressed about someone the
      //    sender was actually shown today).
      const [inSet] = await tx
        .select({ id: dailyIntroductions.id })
        .from(dailyIntroductions)
        .where(
          and(
            eq(dailyIntroductions.viewerUserId, fromUserId),
            eq(dailyIntroductions.candidateUserId, toUserId),
            eq(dailyIntroductions.day, day),
          ),
        )
        .limit(1);
      if (inSet === undefined) {
        throw new NotFoundException({
          code: ErrorCodes.NOT_FOUND,
          message: "This member is not in your introductions today",
        });
      }

      // 3. Already matched? The match is visible to both members, so saying
      //    so leaks nothing — and re-introducing a matched pair is wrong.
      const [existingMatch] = await tx
        .select({ id: matches.id })
        .from(matches)
        .where(and(eq(matches.userLowId, low), eq(matches.userHighId, high)))
        .limit(1);
      if (existingMatch !== undefined) {
        throw new ConflictException({
          code: ErrorCodes.CONFLICT,
          message: "You are already matched with this member",
        });
      }

      // 4. An earlier interest towards this recipient (any day, pending or
      //    matched): re-interested rounds would muddy the one-yes-per-round
      //    semantics and the closure history.
      const [earlier] = await tx
        .select({ id: interests.id })
        .from(interests)
        .where(and(eq(interests.fromUserId, fromUserId), eq(interests.toUserId, toUserId)))
        .limit(1);
      if (earlier !== undefined) {
        throw new ConflictException({
          code: ErrorCodes.CONFLICT,
          message: "You have already expressed interest in this member",
        });
      }

      // 5. Insert today's interest. The unique from+day index is the hard
      //    one-per-day guarantee — a concurrent second insert fails here and
      //    maps to the same 409 the pre-checks raise.
      try {
        await tx.insert(interests).values({
          fromUserId,
          toUserId,
          day,
          expiresAt: new Date(now.getTime() + this.ttlDays * 86_400_000),
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ConflictException({
            code: ErrorCodes.CONFLICT,
            message: "You have already sent your one introduction for today",
          });
        }
        throw err;
      }

      // 6. Reciprocal pending yes? (Exact for the pair thanks to the lock.)
      const [reciprocal] = await tx
        .select({ id: interests.id })
        .from(interests)
        .where(
          and(
            eq(interests.fromUserId, toUserId),
            eq(interests.toUserId, fromUserId),
            isNull(interests.matchId),
            gt(interests.expiresAt, now),
          ),
        )
        .limit(1);
      if (reciprocal === undefined) {
        // Pending — the recipient is never told (spec §4.3).
        return;
      }

      // 7. Bilateral opt-in complete: form the match (ordered pair, unique
      //    per member pair — the DB rejects a second one) and link both
      //    interest rows to it so round history stays exact.
      const [match] = await tx
        .insert(matches)
        .values({ userLowId: low, userHighId: high })
        .onConflictDoNothing()
        .returning();
      if (match === undefined) {
        // Cannot normally happen: step 3 rejects matched pairs. Defensive —
        // a pre-existing match means the round is already decided.
        throw new ConflictException({
          code: ErrorCodes.CONFLICT,
          message: "You are already matched with this member",
        });
      }
      await tx
        .update(interests)
        .set({ matchId: match.id })
        .where(
          and(
            or(
              and(eq(interests.fromUserId, fromUserId), eq(interests.toUserId, toUserId)),
              and(eq(interests.fromUserId, toUserId), eq(interests.toUserId, fromUserId)),
            ),
            isNull(interests.matchId),
          ),
        );
      // M4 (spec §4.5): the conversation opens with the match, in the same
      // transaction — idempotent per match (unique match_id), so a match
      // never exists without its conversation and never gets two.
      await this.conversations.openForMatch(tx, match);
      matchFormed = true;
    });

    if (matchFormed) {
      // Opt-in only (default off) — never fails the request, never blocks
      // the match. Both members are notified, each per their own preference.
      await this.conversations.notifyMatchFormed(low, high);
    }

    return interestAcceptedSchema.parse({ accepted: true });
  }

  /**
   * The member's own resolved round history, newest first: matched entries
   * carry the match id (the UI links toward M4 conversations); closed
   * entries carry nothing else — no counterpart, no reason, no blame.
   * Pending rounds are not resolved yet and never appear.
   */
  async history(userId: string, now: Date = new Date()): Promise<IntroductionHistory> {
    const rows = await this.db
      .select({
        day: interests.day,
        createdAt: interests.createdAt,
        expiresAt: interests.expiresAt,
        matchId: interests.matchId,
      })
      .from(interests)
      .where(eq(interests.fromUserId, userId))
      .orderBy(desc(interests.createdAt));

    // Matched entries are dated by the day the match formed (the reciprocal
    // yes), not the day the sender expressed interest.
    const matchIds = rows.flatMap((row) => (row.matchId === null ? [] : [row.matchId]));
    const matchedDayById = new Map<string, string>();
    if (matchIds.length > 0) {
      const matchRows = await this.db
        .select({ id: matches.id, matchedAt: matches.matchedAt })
        .from(matches)
        .where(inArray(matches.id, matchIds));
      for (const row of matchRows) {
        matchedDayById.set(row.id, brusselsDay(row.matchedAt));
      }
    }

    const entries: HistoryEntry[] = [];
    for (const row of rows) {
      if (row.matchId !== null) {
        entries.push({
          date: matchedDayById.get(row.matchId) ?? brusselsDay(row.createdAt),
          outcome: "matched",
          matchId: row.matchId,
        });
      } else if (row.expiresAt.getTime() <= now.getTime()) {
        // Expired without a reciprocal yes: the neutral closure, shown to
        // the sender only — the recipient is never told (spec §4.3).
        entries.push({ date: brusselsDay(row.expiresAt), outcome: "closed", matchId: null });
      }
    }
    return introductionHistorySchema.parse({ entries });
  }

  /**
   * The member's matches (both said yes), newest first, with the counterpart
   * behind the same privacy floor as introductions. A counterpart erased
   * after the match formed is dropped from the list — never a ghost.
   */
  async listMatches(userId: string): Promise<MatchList> {
    const rows = await this.db
      .select({
        id: matches.id,
        matchedAt: matches.matchedAt,
        userLowId: matches.userLowId,
        userHighId: matches.userHighId,
      })
      .from(matches)
      .where(
        and(
          eq(matches.status, "active"),
          or(eq(matches.userLowId, userId), eq(matches.userHighId, userId)),
        ),
      )
      .orderBy(desc(matches.matchedAt));

    const otherIds = rows.map((row) => (row.userLowId === userId ? row.userHighId : row.userLowId));
    const views: Map<string, IntroductionCandidate> =
      otherIds.length > 0 ? await this.members.loadCandidateViews(otherIds) : new Map();

    return matchListSchema.parse({
      matches: rows.flatMap((row) => {
        const otherId = row.userLowId === userId ? row.userHighId : row.userLowId;
        const withUser = views.get(otherId);
        if (withUser === undefined) return [];
        return [
          {
            id: row.id,
            status: "active" as const,
            matchedAt: row.matchedAt.toISOString(),
            withUser,
          },
        ];
      }),
    });
  }
}

/**
 * Postgres unique-violation (23505). Drizzle wraps pg errors in
 * `DrizzleQueryError` with the original on `.cause`, so check both levels —
 * the unique from+day index is the hard one-per-day guarantee.
 */
function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ((err as { code?: unknown }).code === "23505") return true;
  const cause = (err as { cause?: unknown }).cause;
  return (
    typeof cause === "object" && cause !== null && (cause as { code?: unknown }).code === "23505"
  );
}
