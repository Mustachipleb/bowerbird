import { ConflictException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, asc, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import {
  CONVERSATION_ARCHIVE_AFTER_DAYS,
  CONVERSATION_RETENTION_DAYS,
  ErrorCodes,
  conversationListSchema,
  conversationSchema,
  defaultNotificationPreferences,
  messageListSchema,
  messageSchema,
  notificationPreferencesSchema,
  sharedPromptSchema,
  type Conversation,
  type ConversationList,
  type ConversationStatus,
  type ConversationStatusFilter,
  type Message,
  type MessageList,
  type NotificationPreferences,
  type SharedPrompt,
  type UpdateNotificationPreferencesRequest,
} from "@bowerbird/contracts";

import { MailService } from "../auth/mail.service.js";
import { redactError } from "../common/redact.js";
import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import {
  blocks,
  conversations,
  matches,
  messages,
  notificationPreferences,
  users,
} from "../db/schema.js";
import { PgBossService } from "../jobs/pg-boss.service.js";
import { MemberDirectoryService } from "../members/member-directory.service.js";
import { PushService } from "../push/push.service.js";

import { chooseSharedPrompt } from "./domain/prompt.js";
import {
  NOTIFICATION_DELIVER_JOB,
  type DeferredNotification,
} from "./notification-queue.js";
import { isInQuietHours, nextDeliveryTime } from "./quiet-hours.js";

/** Anything that can run an insert/update: the root DB or an open transaction. */
type DbLike = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/** A conversation row joined with its match pair (the membership gate's shape). */
interface ConversationRow {
  id: string;
  matchId: string;
  status: string;
  openedAt: Date;
  closedAt: Date | null;
  archivedAt: Date | null;
  lastActivityAt: Date;
  prompt: unknown;
  userLowId: string;
  userHighId: string;
}

/** Wire shape: the stored prompt re-validates through the contract. */
function toSharedPrompt(value: unknown): SharedPrompt | null {
  return sharedPromptSchema.nullable().parse(value);
}

/**
 * Conversations (M4, spec §4.5): one per formed match, opened silently
 * when the match forms (idempotent — unique match_id). The lifecycle is
 * `active` → `closed` (one-tap graceful close by either member — neutral,
 * templated, final) or `active` → `archived` (30 days dormant) → `active`
 * (restore).
 *
 * Privacy posture (spec §2.2/§4.5):
 * - No read receipts, no online status, no typing state — no field or
 *   method here could carry them.
 * - The close is neutral for both sides: the response is identical
 *   whoever tapped it and the record keeps no "who closed" (the template
 *   key is a constant).
 * - Counterpart views go through the shared member directory — the same
 *   privacy floor as introductions (contracts `introductionCandidateSchema`).
 * - Notifications are opt-in, default off; email never quotes a message
 *   body or a name, and every failure is logged (redacted) and swallowed —
 *   a match or a send never fails on email.
 */
@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly members: MemberDirectoryService,
    private readonly mail: MailService,
    private readonly push: PushService,
    private readonly config: ConfigService<Env, true>,
    private readonly pgBoss: PgBossService,
  ) {}

  // --- opening (idempotent) -------------------------------------------------

  /**
   * Open the conversation for a freshly formed match, inside the match
   * transaction: a match never exists without its conversation, and never
   * gets two (unique match_id + on-conflict-do-nothing). The opener is the
   * deterministic shared-declaration scaffold — never a score, never
   * invented (spec §4.5).
   */
  async openForMatch(
    db: DbLike,
    match: { id: string; userLowId: string; userHighId: string },
  ): Promise<void> {
    const prompt = await this.promptFor(match.userLowId, match.userHighId);
    await db.insert(conversations).values({ matchId: match.id, prompt }).onConflictDoNothing();
  }

  /**
   * Ensure-on-read: matches formed before M4 (or any gap between the match
   * and this code) get their conversation lazily — the same idempotent
   * open. One anti-join per read; existing conversations are untouched.
   */
  private async ensureOpenForUser(userId: string): Promise<void> {
    const rows = await this.db
      .select({ id: matches.id, userLowId: matches.userLowId, userHighId: matches.userHighId })
      .from(matches)
      .leftJoin(conversations, eq(conversations.matchId, matches.id))
      .where(
        and(
          or(eq(matches.userLowId, userId), eq(matches.userHighId, userId)),
          isNull(conversations.id),
        ),
      );
    for (const row of rows) {
      await this.openForMatch(this.db, row);
    }
  }

  /** The deterministic opener for a pair (committed declaration reads). */
  private async promptFor(lowId: string, highId: string): Promise<SharedPrompt | null> {
    const [a, b] = await this.members.loadDeclarations([lowId, highId]);
    // An erased member has no declarations left — no scaffold (never invented).
    if (a === undefined || b === undefined) return null;
    return chooseSharedPrompt(a, b);
  }

  // --- reads -------------------------------------------------------------------

  /**
   * The member's conversations, newest activity first; `status` filters to
   * one lifecycle state (omitted = everything). Conversations whose
   * counterpart was erased drop out (the ghost rule — the directory never
   * returns a view for a deleted member, so there is nothing honest to
   * render).
   */
  async list(userId: string, status?: ConversationStatusFilter): Promise<ConversationList> {
    await this.ensureOpenForUser(userId);
    const rows = await this.db
      .select({
        id: conversations.id,
        matchId: conversations.matchId,
        status: conversations.status,
        openedAt: conversations.openedAt,
        closedAt: conversations.closedAt,
        archivedAt: conversations.archivedAt,
        lastActivityAt: conversations.lastActivityAt,
        prompt: conversations.prompt,
        userLowId: matches.userLowId,
        userHighId: matches.userHighId,
      })
      .from(conversations)
      .innerJoin(matches, eq(matches.id, conversations.matchId))
      .where(
        and(
          or(eq(matches.userLowId, userId), eq(matches.userHighId, userId)),
          ...(status === undefined ? [] : [eq(conversations.status, status)]),
        ),
      )
      .orderBy(desc(conversations.lastActivityAt));

    const otherIds = rows.map((row) => this.counterpartId(row, userId));
    const views = otherIds.length > 0 ? await this.members.loadCandidateViews(otherIds) : new Map();

    return conversationListSchema.parse({
      conversations: rows.flatMap((row) => {
        const withUser = views.get(this.counterpartId(row, userId));
        if (withUser === undefined) return []; // counterpart erased — drop the row.
        return [this.toConversation(row, withUser)];
      }),
    });
  }

  /** One conversation — same privacy floor; 404 if not yours (no enumeration). */
  async get(userId: string, conversationId: string): Promise<Conversation> {
    await this.ensureOpenForUser(userId);
    const row = await this.requireMembership(userId, conversationId);
    const otherId = this.counterpartId(row, userId);
    const views = await this.members.loadCandidateViews([otherId]);
    const withUser = views.get(otherId);
    if (withUser === undefined) {
      // Counterpart erased — the conversation has nothing honest to show.
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "No such conversation",
      });
    }
    return conversationSchema.parse(this.toConversation(row, withUser));
  }

  /** The full thread, oldest first. Ownership enforced (one 404 envelope). */
  async messages(userId: string, conversationId: string): Promise<MessageList> {
    await this.requireMembership(userId, conversationId);
    const rows = await this.db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        senderId: messages.senderId,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt));
    return messageListSchema.parse({
      messages: rows.map((row) => ({
        id: row.id,
        conversationId: row.conversationId,
        senderId: row.senderId,
        body: row.body,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  }

  // --- writes -------------------------------------------------------------------

  /**
   * Post a message. Only `active` conversations accept sends (closed and
   * archived reject with one neutral 409 — an ending is an ending, and the
   * archive must be restored first). Sending updates `lastActivityAt`, the
   * only "activity" that exists. The recipient is notified only if they
   * opted in (default off) — and the email never quotes the body.
   */
  async send(userId: string, conversationId: string, body: string): Promise<Message> {
    const row = await this.requireMembership(userId, conversationId);
    if (row.status !== "active") {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This conversation is not active",
      });
    }
    // M5 safety net: a block between the pair ends the conversation — the
    // same 409 envelope (the block itself is never revealed). The block
    // flow closes the conversation too; this check covers the race window.
    const otherId = this.counterpartId(row, userId);
    const [blocked] = await this.db
      .select({ id: blocks.id })
      .from(blocks)
      .where(
        or(
          and(eq(blocks.blockerId, userId), eq(blocks.blockedId, otherId)),
          and(eq(blocks.blockerId, otherId), eq(blocks.blockedId, userId)),
        ),
      )
      .limit(1);
    if (blocked !== undefined) {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This conversation is not active",
      });
    }
    const message = await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(messages)
        .values({ conversationId, senderId: userId, body })
        .returning();
      if (inserted === undefined) {
        // INSERT … RETURNING always yields one row — defensive only.
        throw new Error("message insert returned no row");
      }
      await tx
        .update(conversations)
        .set({ lastActivityAt: inserted.createdAt })
        .where(eq(conversations.id, conversationId));
      return inserted;
    });

    // Opt-in notification for the counterpart (default off; never fails the
    // send — see notifyNewMessage).
    await this.notifyNewMessage(userId, this.counterpartId(row, userId), conversationId);

    return messageSchema.parse({
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    });
  }

  /**
   * Graceful close (spec §4.5: "a one-tap, kind, templated ending instead
   * of ghosting"). One 409 for any non-active conversation. The response
   * is the plain conversation view — identical for both members, carrying
   * no "who closed" (there is no such field, on the wire or in the record).
   */
  async close(userId: string, conversationId: string): Promise<Conversation> {
    const row = await this.requireMembership(userId, conversationId);
    if (row.status !== "active") {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This conversation is not active",
      });
    }
    await this.db
      .update(conversations)
      .set({
        status: "closed",
        closedAt: new Date(),
        // The fixed neutral template — there is exactly one, and no owner.
        closeTemplateKey: "graceful",
      })
      .where(eq(conversations.id, conversationId));
    return this.get(userId, conversationId);
  }

  /** Restore an archived conversation (only from `archived`). */
  async restore(userId: string, conversationId: string): Promise<Conversation> {
    const row = await this.requireMembership(userId, conversationId);
    if (row.status !== "archived") {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This conversation is not archived",
      });
    }
    await this.db
      .update(conversations)
      .set({ status: "active", archivedAt: null, lastActivityAt: new Date() })
      .where(eq(conversations.id, conversationId));
    return this.get(userId, conversationId);
  }

  /**
   * Close the conversation between two members neutrally (M5: a block ends
   * the pair's conversation). Identical to a member-tapped graceful close —
   * the same fixed template, no "who closed", no reason: a block must never
   * surface as a blame or an explanation (the blocked member sees the same
   * neutral ending as any close). No-op when the pair has no conversation
   * or it is not active.
   */
  async closeForPair(aId: string, bId: string): Promise<void> {
    const pairMatchIds = this.db
      .select({ id: matches.id })
      .from(matches)
      .where(
        or(
          and(eq(matches.userLowId, aId), eq(matches.userHighId, bId)),
          and(eq(matches.userLowId, bId), eq(matches.userHighId, aId)),
        ),
      );
    await this.db
      .update(conversations)
      .set({
        status: "closed",
        closedAt: new Date(),
        // The fixed neutral template — the same one a member taps; a block
        // never gets its own (visible) template.
        closeTemplateKey: "graceful",
      })
      .where(and(eq(conversations.status, "active"), inArray(conversations.matchId, pairMatchIds)));
  }

  // --- retention (jobs call these; ids are logged, never content) ----------------

  /**
   * Archive conversations inactive for {@link CONVERSATION_ARCHIVE_AFTER_DAYS}
   * (cleanup, not punishment — no notification nag). Returns the count;
   * the rows keep their content and stay restorable.
   */
  async archiveInactive(now: Date = new Date()): Promise<{ archived: number }> {
    const cutoff = new Date(now.getTime() - CONVERSATION_ARCHIVE_AFTER_DAYS * 86_400_000);
    const archived = await this.db
      .update(conversations)
      .set({ status: "archived", archivedAt: now })
      .where(and(eq(conversations.status, "active"), lt(conversations.lastActivityAt, cutoff)))
      .returning({ id: conversations.id });
    if (archived.length > 0) {
      this.logger.log(`archived ${archived.length} dormant conversations`);
    }
    return { archived: archived.length };
  }

  /**
   * Purge archived conversations older than
   * {@link CONVERSATION_RETENTION_DAYS} (messages cascade). The mechanism
   * exists now; M5 publishes the retention-schedule page and reviews the
   * window. Returns the count.
   */
  async purgeArchived(now: Date = new Date()): Promise<{ purged: number }> {
    const cutoff = new Date(now.getTime() - CONVERSATION_RETENTION_DAYS * 86_400_000);
    const purged = await this.db
      .delete(conversations)
      .where(and(eq(conversations.status, "archived"), lt(conversations.archivedAt, cutoff)))
      .returning({ id: conversations.id });
    if (purged.length > 0) {
      this.logger.log(`purged ${purged.length} archived conversations past retention`);
    }
    return { purged: purged.length };
  }

  // --- notification preferences (opt-in, default off) ------------------------------

  /** The member's preferences — an absent row means everything off. */
  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const [row] = await this.db
      .select({
        newMatch: notificationPreferences.newMatch,
        newMessage: notificationPreferences.newMessage,
        quietHoursEnabled: notificationPreferences.quietHoursEnabled,
      })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    return notificationPreferencesSchema.parse(row ?? defaultNotificationPreferences);
  }

  /** Partial update — omitted fields keep their value. */
  async updatePreferences(
    userId: string,
    patch: UpdateNotificationPreferencesRequest,
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(userId);
    const next = {
      newMatch: patch.newMatch ?? current.newMatch,
      newMessage: patch.newMessage ?? current.newMessage,
      quietHoursEnabled: patch.quietHoursEnabled ?? current.quietHoursEnabled,
    };
    await this.db
      .insert(notificationPreferences)
      .values({ userId, ...next })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: { ...next, updatedAt: new Date() },
      });
    return notificationPreferencesSchema.parse(next);
  }

  // --- notifications (opt-in; every failure logged redacted and swallowed) ----------

  /**
   * "New match" — called by the interest round after the match commits.
   * Both members are considered; each gets an email AND (M6) a web push
   * only if their own `newMatch` preference is on (default off). Push
   * payloads are neutral (no content, no names). Channels are independent:
   * an email failure never suppresses the push, and vice versa. Never
   * throws: a match never fails on notification.
   *
   * Quiet hours (P6-8): when the member's `quietHoursEnabled` is on and
   * the Brussels clock is inside 22:00–08:00, the notification is HELD
   * on the `notifications.deliver` queue for the window's end instead —
   * the same courtesy, just not at 3 a.m.
   */
  async notifyMatchFormed(lowId: string, highId: string): Promise<void> {
    for (const userId of [lowId, highId]) {
      try {
        const prefs = await this.getPreferences(userId);
        if (!prefs.newMatch) continue;
        const user = await this.loadNotifyTarget(userId);
        if (user === null) continue;
        const url = `${this.config.get("WEB_APP_URL", { infer: true })}/${user.locale}/conversations`;
        if (prefs.quietHoursEnabled && isInQuietHours(new Date())) {
          await this.holdNotification({ userId, kind: "newMatch", url, locale: user.locale });
          continue;
        }
        await this.sendNotification(user, userId, "newMatch", url);
      } catch (err) {
        this.logger.error(redactError(err));
      }
    }
  }

  /**
   * "New message" — called after a send commits; only the counterpart is
   * considered, and only if their `newMessage` preference is on (default
   * off). Neither the email nor the push ever quotes the body or a name —
   * they link to the conversation (privacy floor). Channels are
   * independent. Quiet hours hold the notification like `notifyMatchFormed`
   * (P6-8). Never throws: a send never fails on notification.
   */
  private async notifyNewMessage(
    senderId: string,
    recipientId: string,
    conversationId: string,
  ): Promise<void> {
    try {
      const prefs = await this.getPreferences(recipientId);
      if (!prefs.newMessage) return;
      const user = await this.loadNotifyTarget(recipientId);
      if (user === null) return;
      const url = `${this.config.get("WEB_APP_URL", { infer: true })}/${user.locale}/conversations/${conversationId}`;
      if (prefs.quietHoursEnabled && isInQuietHours(new Date())) {
        await this.holdNotification({
          userId: recipientId,
          kind: "newMessage",
          url,
          locale: user.locale,
        });
        return;
      }
      await this.sendNotification(user, recipientId, "newMessage", url);
    } catch (err) {
      this.logger.error(redactError(err));
    }
  }

  /**
   * The actual delivery — email + neutral push, channels independent.
   * Called immediately (outside quiet hours) and by the deferred-delivery
   * handler (`deliverDeferred`).
   */
  private async sendNotification(
    user: { email: string; locale: "nl" | "fr" | "en" },
    userId: string,
    kind: "newMatch" | "newMessage",
    url: string,
  ): Promise<void> {
    await this.mail
      .sendNotification({ to: user.email, locale: user.locale, url, kind })
      .catch((err: unknown) => {
        this.logger.error(redactError(err));
      });
    await this.push.notify({ userId, kind, url, locale: user.locale });
  }

  /**
   * Hold a courtesy notification for the end of the quiet window. With
   * the job runner disabled (tests, ops) a held notification is dropped —
   * dropping a courtesy is always acceptable; delaying security mail is
   * not a thing this code path can even express (see notification-queue).
   */
  private async holdNotification(deferred: DeferredNotification): Promise<void> {
    const boss = await this.pgBoss.ready();
    if (boss === null) {
      this.logger.log(
        `quiet hours: held a ${deferred.kind} notification but the job runner is disabled — dropped`,
      );
      return;
    }
    await boss.createQueue(NOTIFICATION_DELIVER_JOB);
    // One-shot delayed delivery: pg-boss 12 schedules() is cron-only; a
    // held courtesy notification is a `send` with `startAfter`.
    await boss.send(NOTIFICATION_DELIVER_JOB, deferred, {
      startAfter: nextDeliveryTime(new Date()),
    });
    this.logger.log(`quiet hours: held a ${deferred.kind} notification for the window's end`);
  }

  /**
   * The deferred-delivery handler (pg-boss `notifications.deliver`):
   * re-checks everything at delivery time — the member may have turned
   * the event or quiet hours off while the notification was held (then
   * the courtesy is gone, or delivered immediately, respectively), and
   * if the window is somehow still open the hold moves to its next end.
   * Never throws: a held notification never fails a queue worker.
   */
  async deliverDeferred(deferred: DeferredNotification): Promise<void> {
    try {
      const prefs = await this.getPreferences(deferred.userId);
      const optedIn =
        deferred.kind === "newMatch" ? prefs.newMatch : prefs.newMessage;
      if (!optedIn) return;
      if (prefs.quietHoursEnabled && isInQuietHours(new Date())) {
        await this.holdNotification(deferred);
        return;
      }
      const user = await this.loadNotifyTarget(deferred.userId);
      if (user === null) return;
      await this.sendNotification(user, deferred.userId, deferred.kind, deferred.url);
    } catch (err) {
      this.logger.error(redactError(err));
    }
  }

  /** Email + locale for a notify target; null when erased/deleted. */
  private async loadNotifyTarget(
    userId: string,
  ): Promise<{ email: string; locale: "nl" | "fr" | "en" } | null> {
    const [user] = await this.db
      .select({ email: users.email, locale: users.locale })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    if (user === undefined) return null;
    return { email: user.email, locale: user.locale as "nl" | "fr" | "en" };
  }

  // --- internals ------------------------------------------------------------------

  private counterpartId(row: { userLowId: string; userHighId: string }, userId: string): string {
    return row.userLowId === userId ? row.userHighId : row.userLowId;
  }

  /**
   * Membership gate: one 404 envelope for "no such conversation" and "not
   * yours" (no enumeration — the same posture as photos and interests).
   * Returns the full conversation row (with the match pair) so callers can
   * render it without a second read.
   */
  private async requireMembership(
    userId: string,
    conversationId: string,
  ): Promise<ConversationRow> {
    const [row] = await this.db
      .select({
        id: conversations.id,
        matchId: conversations.matchId,
        status: conversations.status,
        openedAt: conversations.openedAt,
        closedAt: conversations.closedAt,
        archivedAt: conversations.archivedAt,
        lastActivityAt: conversations.lastActivityAt,
        prompt: conversations.prompt,
        userLowId: matches.userLowId,
        userHighId: matches.userHighId,
      })
      .from(conversations)
      .innerJoin(matches, eq(matches.id, conversations.matchId))
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (row === undefined || (row.userLowId !== userId && row.userHighId !== userId)) {
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "No such conversation",
      });
    }
    return row;
  }

  private toConversation(row: ConversationRow, withUser: Conversation["withUser"]): Conversation {
    return {
      id: row.id,
      matchId: row.matchId,
      status: row.status as ConversationStatus,
      openedAt: row.openedAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      lastActivityAt: row.lastActivityAt.toISOString(),
      prompt: toSharedPrompt(row.prompt),
      withUser,
    };
  }
}
