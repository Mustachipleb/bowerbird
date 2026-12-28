import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { ErrorCodes, exportSchema, type ExportData } from "@bowerbird/contracts";

import { MemberDirectoryService } from "../members/member-directory.service.js";
import { DB, type Database } from "../db/db.module.js";
import {
  auditLog,
  conversations,
  dailyIntroductions,
  interests,
  invites,
  magicLinks,
  matches,
  messages,
  notificationPreferences,
  photos,
  profiles,
  pushSubscriptions,
  reports,
  sessions,
  users,
  webauthnCredentials,
} from "../db/schema.js";
import { toWireProfile } from "../profiles/profiles.service.js";
import { STORAGE_DRIVER, type StorageDriver } from "../photos/storage.js";

/**
 * Data-rights service (M5, TODO P3-4 — GDPR Art. 15/17/20, product
 * decision 2026-12-26): the member's FULL export as downloadable JSON and
 * account erasure.
 *
 * Export completeness rules (TODO lines 176–182):
 * - everything the product holds about the member: account metadata, the
 *   full bower (declarations, questionnaire, dealbreakers), photo metadata
 *   + the stored bytes (base64 — the re-encoded, EXIF-stripped output),
 *   passkey metadata WITHOUT secrets, push subscription metadata WITHOUT
 *   keys, own invites, own conversations with
 *   the shared threads, own reports, notification preferences.
 * - the counterpart in a conversation appears behind the SAME privacy
 *   floor as introductions (`introductionCandidateSchema`) — never their
 *   private data. Conversations whose counterpart was erased drop out,
 *   exactly like every member surface (the ghost rule).
 *
 * Erasure (soft-deleted marker, per the schema's design):
 * - revoke: sessions + passkey rows are deleted; `validateToken` refuses
 *   erased members regardless.
 * - remove: photo ARTIFACTS (storage first — nothing commits until storage
 *   cleanup succeeds, so a storage outage aborts the erase retry-safely
 *   instead of orphaning bytes) + rows, the profile (every declaration,
 *   special-category included), notification preferences, push
 *   subscriptions (device credentials), the member's own
 *   outgoing interests and introduction history, all outstanding magic
 *   links (they carry the member's address).
 * - anonymise: the email becomes `erased:<userId>@erased.invalid` — the
 *   original address is RELEASED, so re-registration with it works — and
 *   `deleted_at` is set (the soft-deleted marker).
 * - retain, anonymised (documented in docs/retention.md): reports/appeals
 *   (safety records, DSA Art. 17 statements) and audit-log rows keep the
 *   (now anonymised) user id; the match/conversation pair is joint content
 *   — the counterpart's copy is theirs, the erased member's messages fall
 *   out with the conversation retention schedule (30d dormant → 180d
 *   archived → purged) and no surface can render them (ghost rule).
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
    private readonly members: MemberDirectoryService,
  ) {}

  /** Everything the product holds about the member (contracts `exportSchema`). */
  async exportFor(userId: string): Promise<ExportData> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    // Unreachable behind SessionGuard (it refuses erased members) — the
    // guard is the truth; this is the belt.
    if (user === undefined) {
      throw new NotFoundException({ code: ErrorCodes.NOT_FOUND, message: "User not found" });
    }

    const [profileRow] = await this.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    const photoRows = await this.db
      .select()
      .from(photos)
      .where(eq(photos.userId, userId))
      .orderBy(photos.createdAt);
    const passkeyRows = await this.db
      .select({
        id: webauthnCredentials.id,
        createdAt: webauthnCredentials.createdAt,
        lastUsedAt: webauthnCredentials.lastUsedAt,
      })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, userId))
      .orderBy(webauthnCredentials.createdAt);
    const inviteRows = await this.db
      .select({
        code: invites.code,
        createdAt: invites.createdAt,
        expiresAt: invites.expiresAt,
        redeemedAt: invites.redeemedAt,
      })
      .from(invites)
      .where(eq(invites.createdById, userId))
      .orderBy(invites.createdAt);

    // Photos: metadata + the stored bytes. A metadata row without bytes is
    // inconsistent state — surface it retryably, never export a hole.
    const photoEntries = [];
    for (const row of photoRows) {
      const body = await this.storage.get(row.storageKey);
      if (body === null) {
        this.logger.error(
          `export: photo ${row.id} metadata exists but storage key ${row.storageKey} does not`,
        );
        throw new ServiceUnavailableException({
          code: ErrorCodes.STORAGE_UNAVAILABLE,
          message: "Photo storage is temporarily unavailable — please try again",
        });
      }
      photoEntries.push({
        id: row.id,
        contentType: row.contentType,
        width: row.width,
        height: row.height,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt.toISOString(),
        data: body.toString("base64"),
      });
    }

    // Conversations: the lifecycle + the counterpart behind the privacy
    // floor + the shared thread (joint content — the export is of the
    // member's data, and the conversation is theirs too).
    const conversationRows = await this.db
      .select({
        id: conversations.id,
        status: conversations.status,
        openedAt: conversations.openedAt,
        closedAt: conversations.closedAt,
        archivedAt: conversations.archivedAt,
        lastActivityAt: conversations.lastActivityAt,
        userLowId: matches.userLowId,
        userHighId: matches.userHighId,
      })
      .from(conversations)
      .innerJoin(matches, eq(matches.id, conversations.matchId))
      .where(or(eq(matches.userLowId, userId), eq(matches.userHighId, userId)))
      .orderBy(desc(conversations.lastActivityAt));
    const otherIds = conversationRows.map((row) =>
      row.userLowId === userId ? row.userHighId : row.userLowId,
    );
    const views = otherIds.length > 0 ? await this.members.loadCandidateViews(otherIds) : new Map();
    const conversationIds = conversationRows.map((row) => row.id);
    const messageRows =
      conversationIds.length > 0
        ? await this.db
            .select()
            .from(messages)
            .where(inArray(messages.conversationId, conversationIds))
            .orderBy(messages.createdAt)
        : [];
    const messagesByConversation = new Map<string, typeof messageRows>();
    for (const message of messageRows) {
      const list = messagesByConversation.get(message.conversationId);
      if (list === undefined) messagesByConversation.set(message.conversationId, [message]);
      else list.push(message);
    }

    const conversationsOut = [];
    for (const row of conversationRows) {
      const otherId = row.userLowId === userId ? row.userHighId : row.userLowId;
      const withUser = views.get(otherId);
      // The ghost rule: an erased counterpart has no honest view to render.
      if (withUser === undefined) continue;
      conversationsOut.push({
        id: row.id,
        status: row.status,
        openedAt: row.openedAt.toISOString(),
        closedAt: row.closedAt?.toISOString() ?? null,
        archivedAt: row.archivedAt?.toISOString() ?? null,
        lastActivityAt: row.lastActivityAt.toISOString(),
        withUser,
        messages: (messagesByConversation.get(row.id) ?? []).map((message) => ({
          id: message.id,
          conversationId: message.conversationId,
          senderId: message.senderId,
          body: message.body,
          createdAt: message.createdAt.toISOString(),
        })),
      });
    }

    // Own reports (the member-facing shape — never the queue view) and the
    // notification preferences (absent row = both off).
    const reportRows = await this.db
      .select()
      .from(reports)
      .where(eq(reports.reporterId, userId))
      .orderBy(desc(reports.createdAt));
    const [prefs] = await this.db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    // Push subscription METADATA (endpoint + createdAt) — the subscription
    // keys are secrets-adjacent and stay server-side (the passkey posture).
    const pushRows = await this.db
      .select({
        endpoint: pushSubscriptions.endpoint,
        createdAt: pushSubscriptions.createdAt,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .orderBy(pushSubscriptions.createdAt);

    return exportSchema.parse({
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        email: user.email,
        locale: user.locale,
        createdAt: user.createdAt.toISOString(),
        restingUntil: user.restingUntil?.toISOString() ?? null,
        restingIndefinitely: user.restingIndefinitely,
      },
      profile: profileRow === undefined ? null : toWireProfile(profileRow),
      photos: photoEntries,
      // Passkey metadata WITHOUT secrets: the row id + timestamps only —
      // the credential id and public key are omitted (public by design,
      // but the export carries nothing an attacker could replay).
      passkeys: passkeyRows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      })),
      // Push subscription metadata WITHOUT the keys (same posture).
      pushSubscriptions: pushRows.map((row) => ({
        endpoint: row.endpoint,
        createdAt: row.createdAt.toISOString(),
      })),
      invites: inviteRows.map((row) => ({
        code: row.code,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        redeemedAt: row.redeemedAt?.toISOString() ?? null,
      })),
      conversations: conversationsOut,
      reports: reportRows.map((row) => ({
        id: row.id,
        category: row.category,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        resolution: row.resolution,
        statementOfReason: row.statementOfReason,
        appealStatus: row.appealStatus,
      })),
      notificationPreferences: {
        newMatch: prefs?.newMatch ?? false,
        newMessage: prefs?.newMessage ?? false,
        quietHoursEnabled: prefs?.quietHoursEnabled ?? false,
      },
    });
  }

  /**
   * Erase the account (GDPR Art. 17 — the soft-deleted-marker flow the
   * schema was designed for). Irreversible from the member's side; the
   * response is a plain 204 and every later call with the same session is
   * a 401 (`validateToken` refuses erased members AND the rows are gone).
   *
   * Retained, anonymised (docs/retention.md): reports/appeals + audit log
   * keep the anonymised user id (safety record, DSA Art. 17 statements);
   * the match/conversation pair is joint content on the conversation
   * retention schedule and no surface can render it (ghost rule).
   */
  async erase(userId: string): Promise<void> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (user === undefined || user.deletedAt !== null) {
      // Unreachable: SessionGuard already refused erased/unknown members.
      throw new Error(`erase: no live user row for ${userId}`);
    }

    // Artifacts FIRST, outside the transaction: nothing commits until the
    // storage cleanup succeeds, so a storage outage aborts the erase
    // (retry-safe — driver deletes are idempotent, the account is intact)
    // instead of committing an erasure that orphans live bytes.
    const photoRows = await this.db
      .select({ storageKey: photos.storageKey })
      .from(photos)
      .where(eq(photos.userId, userId));
    for (const row of photoRows) {
      try {
        await this.storage.delete(row.storageKey);
      } catch (err) {
        this.logger.error(
          `erase: photo artifact delete failed (${err instanceof Error ? err.name : "unknown"})`,
        );
        throw new ServiceUnavailableException({
          code: ErrorCodes.STORAGE_UNAVAILABLE,
          message: "Photo storage is temporarily unavailable — please try again",
        });
      }
    }

    await this.db.transaction(async (tx) => {
      // Revoke: sessions + passkeys + push subscriptions (device
      // credentials are gone; the cookie is dead).
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await tx.delete(webauthnCredentials).where(eq(webauthnCredentials.userId, userId));
      // Magic links carry the member's ADDRESS — purge every outstanding one.
      await tx.delete(magicLinks).where(eq(magicLinks.email, user.email));
      await tx.delete(notificationPreferences).where(eq(notificationPreferences.userId, userId));
      // Push subscriptions are device credentials — gone with the account.
      await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
      // The member's own interaction history: outgoing interests + the
      // introduction sets they were shown. (Rows where they are only the
      // CANDIDATE belong to the counterpart's ledger — kept.)
      await tx.delete(interests).where(eq(interests.fromUserId, userId));
      await tx.delete(dailyIntroductions).where(eq(dailyIntroductions.viewerUserId, userId));
      // Invite vouching references: null them — the codes carry no identity
      // and survive as anonymous records.
      await tx.update(invites).set({ createdById: null }).where(eq(invites.createdById, userId));
      await tx.update(invites).set({ redeemedById: null }).where(eq(invites.redeemedById, userId));
      // The bower itself — every declaration, special-category included.
      await tx.delete(profiles).where(eq(profiles.userId, userId));
      await tx.delete(photos).where(eq(photos.userId, userId));
      // Anonymise the account: the address is RELEASED (re-registration
      // with the same address works — the unique key no longer holds it),
      // the row keeps a soft-deleted marker. Moderation markers (if any)
      // stay: they are the safety record, tied to an anonymised id.
      await tx
        .update(users)
        .set({
          email: `erased:${userId}@erased.invalid`,
          deletedAt: new Date(),
          invitePaused: false,
        })
        .where(eq(users.id, userId));
      // Ops trail: when the erasure happened (append-only audit log; the
      // payload carries nothing — the id IS the anonymised subject).
      await tx.insert(auditLog).values({
        actorUserId: userId,
        action: "account_erased",
        targetType: "user",
        targetId: userId,
        payload: {},
      });
    });

    this.logger.log(`account erased for user ${userId}`);
  }
}
