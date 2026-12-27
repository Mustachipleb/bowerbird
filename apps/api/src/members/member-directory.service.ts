import { Inject, Injectable } from "@nestjs/common";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type {
  Gender,
  Intent,
  IntroductionCandidate,
  Locale,
  RelationshipStyle,
} from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { photos, profiles, users } from "../db/schema.js";
import type { MemberDeclarations } from "../matching/domain/types.js";

/**
 * Declarations plus the display fields the introduction card needs. The
 * domain functions only ever see {@link MemberDeclarations} (pronouns/bio
 * are display, never matching input); this superset is what the directory
 * loads so a card read is one query.
 */
export type MemberView = MemberDeclarations & {
  pronouns: string | null;
  bio: string | null;
};

/**
 * The member directory (shared read path): declarations for the matching
 * domain and privacy-floor candidate views for every cross-member surface
 * (introduction cards, match lists, conversation counterparts).
 *
 * Extracted from the matching services (M4) so the conversations module
 * can reuse the exact same privacy floor without depending on the matching
 * module — one loader, one floor, no drift. The candidate view is the
 * contracts' `introductionCandidateSchema` shape: no email, no
 * dealbreakers, no raw questionnaire values, no exposure counts.
 */
@Injectable()
export class MemberDirectoryService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Declarations for matching: every active member (or the given subset),
   * left-joined with the profile. A member without a profile row is fully
   * undeclared — `languages` falls back to the account locale inside the
   * domain (product decision 2026-12-26).
   *
   * "Active" means: not soft-deleted (erasure), not suspended, not banned
   * (M5 moderation markers). Suspended/banned members never appear as
   * candidates — and, through the shared ghost rule, their rows drop from
   * match lists and conversation counterparts exactly like erased members
   * (a ban never surfaces as a leak or a badge).
   */
  async loadDeclarations(userIds?: string[]): Promise<MemberView[]> {
    const active = and(isNull(users.deletedAt), isNull(users.suspendedAt), isNull(users.bannedAt));
    const where = userIds === undefined ? active : and(active, inArray(users.id, userIds));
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
      const list = photoIdsByUser.get(photo.userId);
      if (list === undefined) photoIdsByUser.set(photo.userId, [photo.id]);
      else list.push(photo.id);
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
