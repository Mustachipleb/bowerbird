import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq } from "drizzle-orm";
import { type WebPushError } from "web-push";

import {
  ErrorCodes,
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  PUSH_TTL_SECONDS,
  defaultNotificationPreferences,
  notificationPreferencesSchema,
  pushSubscriptionViewSchema,
  type Locale,
  type PushKind,
  type PushSubscriptionList,
  type PushSubscriptionRequest,
} from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { notificationPreferences, pushSubscriptions } from "../db/schema.js";
import { redactError, redactText } from "../common/redact.js";
import type { Env } from "../config/env.js";
import { PUSH_TRANSPORT, defaultPushTransport, type PushTransport } from "./push-transport.js";
import { renderPushPayload } from "./push-templates.js";

/**
 * Web push delivery (M6, TODO P4-2).
 *
 * Posture (spec §2.2/§2.3, HANDOFF §3):
 * - **Opt-in only**: every send re-checks the recipient's notification
 *   preferences (the same per-event booleans email uses, default off) —
 *   push can never fire for an event the member did not enable.
 * - **Neutral payloads**: `renderPushPayload` produces localized title +
 *   body + target URL and nothing else — no message content, no names
 *   (lock screens are shared surfaces).
 * - **Fail-safe VAPID**: without all three VAPID env values the service is
 *   inert — subscription endpoints still work (they are harmless rows) but
 *   nothing is ever sent. No external service is required or contacted.
 * - **No leakage in logs**: endpoints are subscription identifiers — they
 *   are stripped from any error text before logging; only status codes and
 *   internal ids are logged.
 * - Expired subscriptions (404/410 from the push service) are deleted on
 *   sight; account erasure deletes the rest (ExportModule).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly vapidConfigured: boolean;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    @Inject(PUSH_TRANSPORT) private readonly transport: PushTransport = defaultPushTransport,
  ) {
    const subject = this.config.get("VAPID_SUBJECT", { infer: true });
    const publicKey = this.config.get("VAPID_PUBLIC_KEY", { infer: true });
    const privateKey = this.config.get("VAPID_PRIVATE_KEY", { infer: true });
    if (subject !== undefined && publicKey !== undefined && privateKey !== undefined) {
      this.transport.setVapidDetails(subject, publicKey, privateKey);
      this.vapidConfigured = true;
    } else {
      // Fail-safe: push is simply off until the operator configures keys.
      this.logger.log(
        "web push disabled — VAPID_SUBJECT/VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not all set",
      );
      this.vapidConfigured = false;
    }
  }

  /** Whether VAPID is configured (the public-key endpoint reports this). */
  get isEnabled(): boolean {
    return this.vapidConfigured;
  }

  /** The VAPID public key for the client, or null when unconfigured. */
  getPublicKey(): string | null {
    if (!this.vapidConfigured) return null;
    return this.config.get("VAPID_PUBLIC_KEY", { infer: true }) ?? null;
  }

  /**
   * Store (or refresh) one browser subscription for the member. Upsert on
   * the unique endpoint: re-subscribing the same endpoint refreshes the
   * keys instead of duplicating. A hard per-member cap keeps a compromised
   * session from flooding the table.
   */
  async subscribe(userId: string, request: PushSubscriptionRequest): Promise<void> {
    const existing = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, request.endpoint))
      .limit(1);
    const isUpdate = existing.length > 0;
    if (!isUpdate) {
      const count = await this.db
        .select({ id: pushSubscriptions.id })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId));
      if (count.length >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
        throw new HttpException(
          {
            code: ErrorCodes.CONFLICT,
            message: "Too many push subscriptions on this account",
          },
          409,
        );
      }
    }
    await this.db
      .insert(pushSubscriptions)
      .values({
        userId,
        endpoint: request.endpoint,
        p256dh: request.keys.p256dh,
        auth: request.keys.auth,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId,
          p256dh: request.keys.p256dh,
          auth: request.keys.auth,
        },
      });
    this.logger.log(`push subscription stored (update=${String(isUpdate)})`);
  }

  /** The member's own subscriptions — endpoint + createdAt, never keys. */
  async listSubscriptions(userId: string): Promise<PushSubscriptionList> {
    const rows = await this.db
      .select({
        endpoint: pushSubscriptions.endpoint,
        createdAt: pushSubscriptions.createdAt,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    return rows.map((row) =>
      pushSubscriptionViewSchema.parse({ ...row, createdAt: row.createdAt.toISOString() }),
    );
  }

  /** Drop one of the member's subscriptions (idempotent). */
  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
  }

  /**
   * Send a neutral push to every subscription of one member — after the
   * per-event opt-in gate (the same preferences email honours). Never
   * throws: a notification never fails a match or a message send.
   */
  async notify(opts: {
    userId: string;
    kind: PushKind;
    url: string;
    locale: Locale;
  }): Promise<void> {
    if (!this.vapidConfigured) return;
    try {
      // Defense in depth: the caller already gated on preferences for the
      // email channel; push re-checks so a future caller can never bypass
      // the opt-in.
      const prefRow = await this.db
        .select({
          newMatch: notificationPreferences.newMatch,
          newMessage: notificationPreferences.newMessage,
          quietHoursEnabled: notificationPreferences.quietHoursEnabled,
        })
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, opts.userId))
        .limit(1);
      const prefs = notificationPreferencesSchema.parse(
        prefRow[0] ?? defaultNotificationPreferences,
      );
      const enabled = opts.kind === "newMatch" ? prefs.newMatch : prefs.newMessage;
      if (!enabled) return;

      const subs = await this.db
        .select({
          id: pushSubscriptions.id,
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, opts.userId));
      if (subs.length === 0) return;

      const payload = JSON.stringify(renderPushPayload(opts.kind, opts.locale, opts.url));
      for (const sub of subs) {
        try {
          await this.transport.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: PUSH_TTL_SECONDS },
          );
        } catch (err) {
          this.logSendFailure(err, sub.id, sub.endpoint);
          // 404/410: the push service says this subscription is gone —
          // drop it (the browser will re-subscribe on next opt-in).
          if (err instanceof Error && "statusCode" in err) {
            const status = (err as WebPushError).statusCode;
            if (status === 404 || status === 410) {
              await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
            }
          }
        }
      }
    } catch (err) {
      this.logger.error(redactError(err));
    }
  }

  /**
   * Failure logging without leakage: the endpoint is a subscription
   * identifier, so it is scrubbed from any error text; what remains is the
   * status code and the internal row id.
   */
  private logSendFailure(err: unknown, subscriptionId: string, endpoint: string): void {
    const status =
      err instanceof Error && "statusCode" in err ? (err as WebPushError).statusCode : "unknown";
    const detail = redactText(String(err instanceof Error ? err.message : err))
      .split(endpoint)
      .join("[redacted-endpoint]");
    this.logger.warn({ subscriptionId, status: String(status), detail }, "push send failed");
  }
}
