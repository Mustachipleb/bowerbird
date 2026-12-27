import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import {
  DAILY_SET_SIZE_DEFAULT,
  DAILY_SET_SIZE_MAX,
  DAILY_SET_SIZE_MIN,
  RECENTLY_SHOWN_WINDOW_DAYS,
  dailySetSchema,
  whyBulletSchema,
  type DailySet,
  type Gender,
  type Intent,
  type IntroductionCandidate,
  type Locale,
  type RelationshipStyle,
  type WhyBullet,
} from "@bowerbird/contracts";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { dailyIntroductions, interests, matches, photos, profiles, users } from "../db/schema.js";

import {
  computeAlignment,
  evaluateEligibility,
  explainAlignment,
  scheduleDailySet,
  type AlignmentBand,
  type MemberDeclarations,
  type ScheduleCandidate,
} from "./domain/index.js";

/**
 * Declarations plus the display fields the introduction card needs. The
 * domain functions only ever see {@link MemberDeclarations} (pronouns/bio
 * are display, never matching input); this superset is what the service
 * loads so a card read is one query.
 */
export type MemberView = MemberDeclarations & {
  pronouns: string | null;
  bio: string | null;
};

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

    const members = await this.loadDeclarations();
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

    // Already matched — never re-introduced (M3: the gate is a no-op for
    // blocks until M5; matches exist from M3 onward).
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
    const views = candidateIds.length > 0 ? await this.loadCandidateViews(candidateIds) : new Map();

    const introductions = rows.flatMap((row) => {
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
    });
  }

  /**
   * Declarations for matching: every active member (or the given subset),
   * left-joined with the profile. A member without a profile row is fully
   * undeclared — `languages` falls back to the account locale inside the
   * domain (product decision 2026-12-26).
   */
  async loadDeclarations(userIds?: string[]): Promise<MemberView[]> {
    // Soft-deleted members never appear as candidates — not in generation
    // (the member loop) and not on a card that outlived their erasure
    // (the candidate view drops the row; see getTodaySet).
    const where =
      userIds === undefined
        ? isNull(users.deletedAt)
        : and(isNull(users.deletedAt), inArray(users.id, userIds));
    const rows = await this.db
      .select({
        userId: users.id,
        locale: users.locale,
        gender: profiles.gender,
        pronouns: profiles.pronouns,
        attraction: profiles.attraction,
        languages: profiles.languages,
        intent: profiles.intent,
        relationshipStyle: profiles.relationshipStyle,
        birthYear: profiles.birthYear,
        ageRangeMin: profiles.ageRangeMin,
        ageRangeMax: profiles.ageRangeMax,
        city: profiles.city,
        bio: profiles.bio,
        questionnaire: profiles.questionnaire,
        dealbreakers: profiles.dealbreakers,
      })
      .from(users)
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .where(where);

    return rows.map((row) => ({
      userId: row.userId,
      locale: row.locale as Locale,
      gender: row.gender as Gender | null,
      pronouns: row.pronouns,
      bio: row.bio,
      attraction: row.attraction ?? [],
      languages: row.languages ?? [],
      intent: row.intent as Intent | null,
      relationshipStyle: row.relationshipStyle as RelationshipStyle | null,
      birthYear: row.birthYear,
      ageRangeMin: row.ageRangeMin,
      ageRangeMax: row.ageRangeMax,
      city: row.city,
      questionnaire: row.questionnaire ?? {},
      dealbreakers: row.dealbreakers ?? {},
    }));
  }

  /**
   * Privacy-floor candidate views for the given members: the declarations
   * that explain an introduction plus photo ids — nothing else (contract
   * `introductionCandidateSchema`: no email, no dealbreakers, no raw
   * questionnaire values, no exposure counts). Erased/deleted members are
   * simply absent from the map, so callers drop their rows instead of
   * surfacing ghosts.
   */
  async loadCandidateViews(userIds: string[]): Promise<Map<string, IntroductionCandidate>> {
    const [declarations, photoRows] = await Promise.all([
      this.loadDeclarations(userIds),
      userIds.length > 0
        ? this.db
            .select({ id: photos.id, userId: photos.userId })
            .from(photos)
            .where(inArray(photos.userId, userIds))
            .orderBy(photos.createdAt)
        : Promise.resolve([]),
    ]);
    const photoIdsByUser = new Map<string, string[]>();
    for (const photo of photoRows) {
      addToList(photoIdsByUser, photo.userId, photo.id);
    }
    const views = new Map<string, IntroductionCandidate>();
    for (const member of declarations) {
      views.set(member.userId, {
        userId: member.userId,
        gender: member.gender,
        pronouns: member.pronouns,
        birthYear: member.birthYear,
        city: member.city,
        bio: member.bio,
        languages: member.languages,
        photoIds: photoIdsByUser.get(member.userId) ?? [],
      });
    }
    return views;
  }
}

function addToSet<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key);
  if (set === undefined) map.set(key, new Set([value]));
  else set.add(value);
}

function addToList<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}
