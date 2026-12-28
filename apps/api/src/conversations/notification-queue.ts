/**
 * The deferred-delivery queue (character pass P6-8, TODO P6-8): a pg-boss
 * job name + payload for courtesy notifications held by quiet hours.
 * Queue names reject colons (pg-boss 12 validates `/^[\w.\-/]+$/`).
 *
 * Scope: ONLY the two opt-in courtesy events (new match / new message).
 * Magic links, passkey notices and every other auth/security email never
 * touch this queue — quiet hours are a courtesy window, never a delay
 * lever on security.
 */
export const NOTIFICATION_DELIVER_JOB = "notifications.deliver";

/** One held notification: who gets which neutral notification, and where. */
export interface DeferredNotification {
  userId: string;
  kind: "newMatch" | "newMessage";
  /** The neutral link (never a message body, never a name). */
  url: string;
  locale: "nl" | "fr" | "en";
}