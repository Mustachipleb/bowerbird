import { z } from "zod";

/**
 * Web push contracts (M6 — TODO P4-2).
 *
 * Hard rules encoded here:
 * - Push is **opt-in, per event type**: it follows the same notification
 *   preferences as email (new match / new message — both default off). The
 *   protocol has no other event kind, so a "liked you" / re-engagement push
 *   cannot exist even if a buggy service tried to send one.
 * - **Neutral payloads**: the payload carries a localized title + body and
 *   a target URL — never a message body, never a member name (no sensitive
 *   lock-screen data; privacy floor). The body strings live in the API's
 *   push templates (nl/fr/en), chosen by the recipient's locale.
 * - **Keys never come back**: a subscription request carries the endpoint +
 *   the browser's public keys; every response shape in this file strips
 *   them (the view is endpoint + createdAt only).
 * - VAPID is fail-safe: when the operator has not configured keys, the API
 *   simply does not push — no external service, no degradation elsewhere.
 */

/** The only push event kinds that exist (same as the email notification kinds). */
export const PUSH_KINDS = ["newMatch", "newMessage"] as const;

export const pushKindSchema = z.enum(PUSH_KINDS);
export type PushKind = (typeof PUSH_KINDS)[number];

/**
 * A browser PushSubscription as the client registers it: the endpoint URL
 * plus the subscription's public keys (`p256dh` is the browser's public
 * key; `auth` is the shared secret used to encrypt payloads — stored
 * server-side, never returned).
 */
export const pushSubscriptionRequestSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});
export type PushSubscriptionRequest = z.infer<typeof pushSubscriptionRequestSchema>;

/** Unsubscribe request: the endpoint to drop (idempotent). */
export const pushUnsubscribeRequestSchema = z.object({
  endpoint: z.string().url(),
});
export type PushUnsubscribeRequest = z.infer<typeof pushUnsubscribeRequestSchema>;

/**
 * The member's own subscription view — endpoint + creation time only. The
 * keys (including the `auth` secret) never cross the wire back: unknown
 * keys are STRIPPED (the house convention — a buggy service that attaches
 * them cannot push them through).
 */
export const pushSubscriptionViewSchema = z.object({
  endpoint: z.string(),
  createdAt: z.iso.datetime(),
});
export type PushSubscriptionView = z.infer<typeof pushSubscriptionViewSchema>;

export const pushSubscriptionListSchema = z.array(pushSubscriptionViewSchema);
export type PushSubscriptionList = z.infer<typeof pushSubscriptionListSchema>;

/**
 * The VAPID public key for `PushManager.subscribe()`. It is public
 * information by design (the browser sends it to push services); `null`
 * means the operator has not configured VAPID — the client then offers no
 * push toggle at all (fail-safe, no external service).
 */
export const vapidPublicKeySchema = z.object({
  publicKey: z.string().min(1).nullable(),
});
export type VapidPublicKey = z.infer<typeof vapidPublicKeySchema>;

/**
 * How long an undelivered push is retried by the push service (seconds).
 * One day: a "new message" notification is useful while the member is
 * around, not a month later — no engineered persistence (spec §2.2).
 */
export const PUSH_TTL_SECONDS = 86_400;

/**
 * Cap on stored subscriptions per member. Browsers rotate endpoints
 * (private windows, reinstalls); twenty is far beyond any real device
 * fleet and keeps a compromised session from flooding the table.
 */
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 20;
