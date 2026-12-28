import { z } from "zod";

import { introductionCandidateSchema } from "./matching.js";

/**
 * Conversation contracts (M4 — spec §4.5).
 *
 * Hard rules encoded here:
 * - No read receipts, no online status, no typing indicators (spec §4.5):
 *   there is deliberately no field in this file that could carry them —
 *   not on messages, not on conversations, not in the preferences.
 * - Graceful close is one-tap, templated and neutral for both sides: the
 *   close request carries no reason and the close response is identical
 *   whoever tapped it — there is no "who closed" field in the protocol, so
 *   there is nothing to leak or to blame.
 * - Messages are plain text with a length cap; nothing derived, no scores,
 *   no engagement data (spec §2.2).
 * - Notification preferences are opt-in, default **off** (product decision
 *   2026-12-26); the only event types are "new match" and "new message" —
 *   there is no "someone liked you" and no re-engagement anywhere.
 */

// --- retention constants (published schedule; M5 documents the full policy) -----

/**
 * Active conversations with no activity for this many days archive gently
 * (cleanup, not punishment — spec §4.5). No notification nag. Archived
 * conversations stay retrievable and restorable.
 */
export const CONVERSATION_ARCHIVE_AFTER_DAYS = 30;

/**
 * Archived conversation content is purged after this many days, per the
 * published retention schedule (TODO P2 decision: M5 wires the final purge
 * + the public schedule page; the timer and the status fields exist now).
 */
export const CONVERSATION_RETENTION_DAYS = 180;

/** Maximum message length in characters (application-validated; the DB column is text). */
export const CONVERSATION_MAX_MESSAGE_LENGTH = 2000;

// --- the shared prompt (scaffold, never small talk — spec §4.5) ------------------

/**
 * The stable keys of the conversation opener. Chosen deterministically from
 * the pair's shared declarations (same inputs as the introduction why
 * bullets — never a score, never behavioural): shared intent first, then
 * shared values, then a shared language. The web renders `key` + `params`
 * localized (nl/fr/en), reusing the bower catalogues so an opener always
 * says exactly what both members declared.
 */
export const SHARED_PROMPT_KEYS = ["sharedIntent", "sharedValues", "sharedLanguage"] as const;

export const sharedPromptKeySchema = z.enum(SHARED_PROMPT_KEYS);
export type SharedPromptKey = (typeof SHARED_PROMPT_KEYS)[number];

/**
 * `params` carries the primitives that fill localized templates — e.g.
 * `sharedIntent: { intent }`, `sharedValues: { values: string[] }`,
 * `sharedLanguage: { language }`. A pair with nothing declared in common
 * yet gets `null` (the UI shows no opener scaffold — an empty bower is
 * valid, the prompt must never invent declarations).
 */
export const sharedPromptSchema = z.object({
  key: sharedPromptKeySchema,
  params: z.record(z.string(), z.union([z.string(), z.number(), z.string().array()])).optional(),
});

export type SharedPrompt = z.infer<typeof sharedPromptSchema>;

// --- conversation ------------------------------------------------------------------

/**
 * Conversation lifecycle: `active` → `closed` (one-tap graceful close by
 * either member — neutral, templated, final) or `active` → `archived`
 * (30 days dormant, or a member archives it themselves) → `active`
 * (restore). A closed conversation rejects sends; an archived one must be
 * restored first. Status is per conversation — the match itself never
 * changes status (a closed conversation is an ending, not an un-match).
 */
export const conversationStatusSchema = z.enum(["active", "closed", "archived"]);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

/**
 * One conversation: the lifecycle fields, the opener scaffold and the
 * counterpart view — which uses the same privacy floor as introductions
 * (no email, no dealbreakers, no raw questionnaire values). No message
 * counts, no last-reader fields, no unread state: the list is a list of
 * conversations, nothing more.
 */
export const conversationSchema = z.object({
  id: z.uuid(),
  matchId: z.uuid(),
  status: conversationStatusSchema,
  openedAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  /** Last send or restore — the archive job's inactivity clock. */
  lastActivityAt: z.iso.datetime(),
  /** The deterministic opener scaffold, or null when nothing is shared yet. */
  prompt: sharedPromptSchema.nullable(),
  withUser: introductionCandidateSchema,
});

export type Conversation = z.infer<typeof conversationSchema>;

/**
 * `GET /api/me/conversations` — the member's conversations, ordered by
 * `lastActivityAt` descending. `?status=` filters to one status; omitted
 * returns everything (the UI splits "active" — active + closed endings —
 * from the archive). Deliberately small — a list of your conversations,
 * not a feed.
 */
export const conversationStatusFilterSchema = z.enum(["active", "closed", "archived"]);
export type ConversationStatusFilter = z.infer<typeof conversationStatusFilterSchema>;

export const conversationListQuerySchema = z.object({
  status: conversationStatusFilterSchema.optional(),
});

export const conversationListSchema = z.object({
  conversations: z.array(conversationSchema),
});

export type ConversationList = z.infer<typeof conversationListSchema>;

// --- messages -------------------------------------------------------------------------

/**
 * One message: plain text, one sender, a timestamp. There is no read
 * state, no delivery state, no edited/deleted marker and no reactions —
 * the row is the message and nothing else (spec §4.5).
 */
export const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  senderId: z.uuid(),
  body: z.string(),
  createdAt: z.iso.datetime(),
});

export type Message = z.infer<typeof messageSchema>;

/** `GET /api/me/conversations/:id/messages` — the full thread, oldest first. */
export const messageListSchema = z.object({
  messages: z.array(messageSchema),
});

export type MessageList = z.infer<typeof messageListSchema>;

/**
 * `POST /api/me/conversations/:id/messages { body }`. Trimmed, 1–2000
 * characters. Closed and archived conversations reject sends (409) — an
 * ending is an ending, and the archive must be restored first. The
 * response is the stored message; sending updates the conversation's
 * `lastActivityAt` (the only "activity" that exists).
 */
export const sendMessageRequestSchema = z.object({
  body: z.string().trim().min(1).max(CONVERSATION_MAX_MESSAGE_LENGTH),
});

export type SendMessageRequest = z.infer<typeof sendMessageRequestSchema>;

// --- notification preferences (opt-in, default off — product decision 2026-12-26) ----

/**
 * Per-user notification preferences. Both default **false**: the product
 * sends no email unless a member explicitly opts in, per event type. The
 * only event types that exist are "new match" and "new message" — there is
 * no "liked you", no reminder and no re-engagement preference to toggle.
 * The account page carries the controls and an unsubscribe/settings link
 * everywhere email is sent.
 */
export const notificationPreferencesSchema = z.object({
  newMatch: z.boolean(),
  newMessage: z.boolean(),
  /**
   * Quiet hours (character pass P6-8, TODO P6-8): when on, opt-in
   * new-match/new-message email + push are held during the quiet window
   * (22:00–08:00 Europe/Brussels) and delivered at its end. Default off.
   * Auth/security mail (magic links, passkey notices) is NEVER held —
   * this is a courtesy delivery window, never a delay lever.
   */
  quietHoursEnabled: z.boolean(),
});

export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

/** The default preference row: everything off, delivery immediate. */
export const defaultNotificationPreferences: NotificationPreferences = {
  newMatch: false,
  newMessage: false,
  quietHoursEnabled: false,
};

/** `PUT /api/me/notification-preferences` — partial update; omitted fields keep their value. */
export const updateNotificationPreferencesRequestSchema = z.object({
  newMatch: z.boolean().optional(),
  newMessage: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
});

export type UpdateNotificationPreferencesRequest = z.infer<
  typeof updateNotificationPreferencesRequestSchema
>;
