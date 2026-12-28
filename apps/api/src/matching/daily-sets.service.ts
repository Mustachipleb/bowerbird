import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import {
  DAILY_SET_SIZE_DEFAULT,
  DAILY_SET_SIZE_MAX,
  DAILY_SET_SIZE_MIN,
  RECENTLY_SHOWN_WINDOW_DAYS,
  dailySetSchema,
  whyBulletSchema,
  type DailySet,
  type WhyBullet,
} from "@bowerbird/contracts";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { MemberDirectoryService } from "../members/member-directory.service.js";
import { SafetyService } from "../trust/safety.service.js";
import { dailyIntroductions, interests, matches } from "../db/schema.js";

import { RestingService } from "./resting.service.js";

import {
  computeAlignment,
  evaluateEligibility,
  explainAlignment,
  scheduleDailySet,
  type AlignmentBand,
  type ScheduleCandidate,
} from "./domain/index.js";

/** Wire shape: the stored why-bullets re-validate through the contract. */
function toWhyBullets(value: unknown): WhyBullet[] {
  return whyBulletSchema.array().parse(value);
}

/**
 * Daily introduction sets (M3, spec §4.2/§4.3): generation and reads.
 *
 * Generation is **idempotent per member per Europe/Brussels day** (the
 * unique viewer+candidate+day constraint plus a skip-if-present check):
 * re-running the job — or running it alongside the on-demand fallback —
 * never duplicates or reshuffles a set that was already shown. A member
 * whose set exists is never recomputed: what was shown stays shown.
 *
 * Only active, non-deleted members are scheduled; a member without a
 * profile row is treated as fully undeclared (the language fallback still
 * applies) — profiles are created lazily by the bower itself, never by
 * matching, and no fake candidates are ever invented.
 *
 * The fair-exposure machinery lives in the pure domain module
 * ({@link scheduleDailySet}); this service only loads declarations and
 * exposure counts and inserts the result. No behavioural input exists
 * anywhere in this path (spec §2.2/§5).
 */
@Injectable()
export class DailySetsService {
  private readonly logger = new Logger(DailySetsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    private readonly members: MemberDirectoryService,
    private readonly safety: SafetyService,
    private readonly resting: RestingService,
  ) {}

  /** The configured set size, clamped to the 3..5 product clamp. */
  get targetSize(): number {
    const configured = this.config.get("DAILY_SET_SIZE", { infer: true }) ?? DAILY_SET_SIZE_DEFAULT;
    return Math.min(Math.max(configured, DAILY_SET_SIZE_MIN), DAILY_SET_SIZE_MAX);
  }

  /**
   * Generate daily sets for every active member without one yet. With
   * `onlyUserId`, generate for that single member (the on-demand fallback
   * behind `GET /me/introductions/today` — safe and idempotent, so users
   * are never stranded when the scheduled job has not run).
   */
  async generateForDay(
    day: string,
    onlyUserId?: string,
  ): Promise<{ viewers: number; rows: number }> {
    const now = new Date();
    const currentYear = now.getUTCFullYear();

    // Resting mode (IDEAS.MD idea 6): a resting member is neither scheduled
    // for a set nor introduced to anyone — one filter, both directions
    // (symmetric silence, never a badge or a metric). Matches, conversations
    // and pending interests from before the rest are untouched; the
    // directory's own "active" filter (erasure/moderation) is unchanged.
    const resting = await this.resting.restingUserIds(now);
    const members = (await this.members.loadDeclarations()).filter(
      (member) => !resting.has(member.userId),
    );
    const byId = new Map(members.map((m) => [m.userId, m]));

    // Viewers that already have a set for this day are skipped — what was
    // shown stays shown (idempotent re-runs, concurrent instances safe).
    const doneRows = await this.db
      .selectDistinct({ viewerUserId: dailyIntroductions.viewerUserId })
      .from(dailyIntroductions)
      .where(eq(dailyIntroductions.day, day));
    const done = new Set(doneRows.map((r) => r.viewerUserId));
    if (onlyUserId !== undefined && done.has(onlyUserId)) {
      // The on-demand fallback is idempotent: a member who already has
      // today's set never gets a fresh one (what was shown stays shown).
      return { viewers: 0, rows: 0 };
    }

    // Exposure ledger: the daily_introductions table IS the record (no
    // separate fairness ledger, no metric columns — spec §2.2).
    const exposureRows = await this.db
      .select({
        candidateUserId: dailyIntroductions.candidateUserId,
        count: sql<number>`count(*)::int`,
        lastShownDay: sql<string | null>`max(${dailyIntroductions.day})`,
      })
      .from(dailyIntroductions)
      .groupBy(dailyIntroductions.candidateUserId);
    const exposure = new Map(exposureRows.map((r) => [r.candidateUserId, r]));

    // Already matched — never re-introduced (matches exist from M3 onward;
    // blocks are resolved below, M5).
    const matchedRows = await this.db
      .select({ low: matches.userLowId, high: matches.userHighId })
      .from(matches)
      .where(eq(matches.status, "active"));
    const matched = new Map<string, Set<string>>();
    for (const row of matchedRows) {
      addToSet(matched, row.low, row.high);
      addToSet(matched, row.high, row.low);
    }

    // Pending yeses (not yet expired, no match yet): a member never appears
    // again for a candidate they already said yes to while that round is
    // open (the one-interest-per-day rule makes same-day duplicates
    // impossible anyway, but a pending yes from an earlier day must not
    // reappear either).
    const pendingInterestRows = await this.db
      .select({ fromUserId: interests.fromUserId, toUserId: interests.toUserId })
      .from(interests)
      .where(and(isNull(interests.matchId), gt(interests.expiresAt, now)));
    const expressedInterest = new Map<string, Set<string>>();
    for (const row of pendingInterestRows) {
      addToSet(expressedInterest, row.fromUserId, row.toUserId);
    }

    // Blocks (M5): bilateral hiding — the symmetric set per viewer, so a
    // blocked pair is never introduced in either direction (the domain's
    // `blocked` gate; the absence is never explained).
    const blockPairs = await this.safety.loadAllBlockPairs();
    const blocked = new Map<string, Set<string>>();
    for (const row of blockPairs) {
      addToSet(blocked, row.blockerId, row.blockedId);
      addToSet(blocked, row.blockedId, row.blockerId);
    }

    let viewers = 0;
    let rows = 0;
    for (const viewer of members) {
      if (onlyUserId !== undefined && viewer.userId !== onlyUserId) continue;
      if (done.has(viewer.userId)) continue;

      const eligible = members
        .filter((candidate) => candidate.userId !== viewer.userId)
        .filter(
          (candidate) =>
            evaluateEligibility(
              viewer,
              candidate,
              {
                viewerId: viewer.userId,
                blocked: blocked.get(viewer.userId),
                matched: matched.get(viewer.userId),
                expressedInterestIn: expressedInterest.get(viewer.userId),
              },
              currentYear,
            ).eligible,
        );

      const scheduleCandidates: ScheduleCandidate[] = eligible.map((candidate) => ({
        candidateId: candidate.userId,
        band: computeAlignment(viewer, candidate).band,
        exposure: {
          candidateId: candidate.userId,
          allTimeCount: exposure.get(candidate.userId)?.count ?? 0,
          lastShownDay: exposure.get(candidate.userId)?.lastShownDay ?? null,
        },
      }));

      const picked = scheduleDailySet(scheduleCandidates, {
        day,
        viewerId: viewer.userId,
        targetSize: this.targetSize,
        recentlyShownWindowDays: RECENTLY_SHOWN_WINDOW_DAYS,
      });
      if (picked.length === 0) continue;

      // One multi-row insert per viewer: atomic, and the unique constraint
      // makes a concurrent duplicate insert a no-op rather than an error.
      const values = picked.map((candidateId) => {
        const candidate = byId.get(candidateId);
        if (candidate === undefined) {
          throw new Error(`scheduled candidate ${candidateId} vanished mid-generation`);
        }
        const { band } = computeAlignment(viewer, candidate);
        return {
          viewerUserId: viewer.userId,
          candidateUserId: candidateId,
          day,
          alignmentBand: band satisfies AlignmentBand,
          why: explainAlignment(viewer, candidate),
        };
      });
      await this.db.insert(dailyIntroductions).values(values).onConflictDoNothing();
      viewers += 1;
      rows += values.length;
    }

    if (viewers > 0) {
      this.logger.log(`generated ${rows} introduction rows for ${viewers} member(s) on ${day}`);
    }
    return { viewers, rows };
  }

  /**
   * The member's set for one day: candidate views (the privacy floor),
   * why-bullets, today's interest state, pending expiry and round closure.
   * Generates on demand first (idempotent) so the endpoint never strands a
   * member when the scheduled job has not run.
   */
  async getTodaySet(userId: string, day: string, now: Date = new Date()): Promise<DailySet> {
    await this.generateForDay(day, userId);

    const rows = await this.db
      .select()
      .from(dailyIntroductions)
      .where(and(eq(dailyIntroductions.viewerUserId, userId), eq(dailyIntroductions.day, day)))
      .orderBy(dailyIntroductions.createdAt, dailyIntroductions.id);

    const candidateIds = rows.map((r) => r.candidateUserId);
    const views =
      candidateIds.length > 0 ? await this.members.loadCandidateViews(candidateIds) : new Map();

    // M5: a block after generation hides gracefully — the blocked candidate
    // drops from the set (the absence is never explained; the rest of the
    // set stays, exactly like the ghost rule for erased members).
    const viewerBlocked = await this.safety.blockedSetForViewer(userId);

    const introductions = rows.flatMap((row) => {
      if (viewerBlocked.has(row.candidateUserId)) {
        return [];
      }
      const candidate = views.get(row.candidateUserId);
      if (candidate === undefined) {
        // The candidate was erased or deleted between generation and read:
        // drop the card (never surface a ghost), keep the rest of the set.
        this.logger.warn(`introduction row references vanished candidate ${row.candidateUserId}`);
        return [];
      }
      return [{ candidate, why: toWhyBullets(row.why) }];
    });

    // Today's single outgoing interest (DB-enforced: at most one per member
    // per Europe/Brussels day — the unique from+day index).
    const [interestUsed] = await this.db
      .select({ id: interests.id })
      .from(interests)
      .where(and(eq(interests.fromUserId, userId), eq(interests.day, day)))
      .limit(1);

    // The newest interest row drives pending + closure: pending while its
    // expiry is in the future; closure only once resolved (matched or
    // expired). Recipients are never told (spec §4.3) — this is the
    // sender's own state only.
    const [latest] = await this.db
      .select({ matchId: interests.matchId, expiresAt: interests.expiresAt })
      .from(interests)
      .where(eq(interests.fromUserId, userId))
      .orderBy(desc(interests.createdAt))
      .limit(1);

    let closure: DailySet["closure"] = null;
    if (latest !== undefined) {
      if (latest.matchId !== null) {
        closure = { outcome: "matched", matchId: latest.matchId };
      } else if (latest.expiresAt.getTime() <= now.getTime()) {
        closure = { outcome: "closed", matchId: null };
      }
    }

    // Resting mode (IDEAS.MD idea 6): the calm line replaces the composed
    // empty day — but only when there is nothing to show; a set generated
    // before the rest still renders (what was shown stays shown).
    const restingNow = (await this.resting.getState(userId)).resting;

    return dailySetSchema.parse({
      date: day,
      introductions,
      outgoingInterestUsed: interestUsed !== undefined,
      pendingInterest:
        latest !== undefined &&
        latest.matchId === null &&
        latest.expiresAt.getTime() > now.getTime()
          ? { expiresAt: latest.expiresAt.toISOString() }
          : null,
      closure,
      resting: restingNow && introductions.length === 0,
    });
  }
}

function addToSet<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key);
  if (set === undefined) map.set(key, new Set([value]));
  else set.add(value);
}
