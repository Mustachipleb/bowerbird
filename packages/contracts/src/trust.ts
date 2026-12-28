import { z } from "zod";

import { conversationStatusSchema, messageSchema } from "./conversation.js";
import { introductionCandidateSchema } from "./matching.js";
import { profileSchema } from "./profile.js";

/**
 * Trust & safety contracts (M5 — spec §3/§6.1, DSA notice-and-action and
 * internal complaint handling).
 *
 * Hard rules encoded here:
 * - **No public metrics**: a member sees only their OWN reports (status +
 *   statement of reason). There is no schema here for a public report
 *   count, leaderboard or per-member moderation badge — the wire shapes
 *   that exist cannot carry them.
 * - **No leakage in either direction**: a block is invisible to the
 *   blocked member beyond the graceful absence (the product never renders
 *   "you were blocked"); the report reporter's identity never crosses to
 *   the reported member, and the reported member's identity never crosses
 *   to the reporter beyond the neutral close.
 * - **Statements of reason** (DSA Art. 17) are stored for every action
 *   that affects a member and are shown to the affected member.
 * - **Aggregate-only transparency** (DSA Art. 15/§5): the transparency
 *   metrics schema carries counts and a gender-balance share — never
 *   per-member data.
 */

// --- report categories (notice-and-action) ------------------------------------

/**
 * The report categories that exist. Deliberately a closed set: the API
 * rejects anything else, and the UI can only offer these. "other" exists so
 * a report is never impossible to file — it is not a ranking or a metric.
 */
export const REPORT_CATEGORIES = [
  "harassment",
  "hate_speech",
  "sexual_content",
  "spam_or_scam",
  "impersonation",
  "minor_safety",
  "other",
] as const;

export const reportCategorySchema = z.enum(REPORT_CATEGORIES);
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/** Maximum free-text details length (trimmed) on a report/appeal/complaint. */
export const REPORT_MAX_DETAILS_LENGTH = 2000;

/** Maximum statement-of-reason length (trimmed) — admin-written. */
export const STATEMENT_MAX_LENGTH = 4000;

// --- lifecycle enums ------------------------------------------------------------

export const REPORT_STATUSES = ["pending", "reviewing", "resolved", "dismissed"] as const;
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * The moderation actions that exist. Every action that affects a member
 * (warning/suspension/ban) requires a statement of reason; `dismiss` and
 * the invite-budget toggles do not.
 */
export const MODERATION_ACTIONS = [
  "dismiss",
  "warning",
  "suspension",
  "ban",
  "pause_invites",
  "resume_invites",
] as const;
export const moderationActionSchema = z.enum(MODERATION_ACTIONS);
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];

/** Actions that affect a member and therefore require a statement. */
export const MEMBER_AFFECTING_ACTIONS = ["warning", "suspension", "ban"] as const;

export const APPEAL_STATUSES = ["none", "submitted", "upheld", "rejected"] as const;
export const appealStatusSchema = z.enum(APPEAL_STATUSES);
export type AppealStatus = (typeof APPEAL_STATUSES)[number];

/**
 * `appeal` = against a moderation decision on the member's own report or
 * about the member; `complaint` = the DSA Art. 20 internal complaint about
 * the service itself (no report needed). One table, one flow, two kinds.
 */
export const APPEAL_KINDS = ["appeal", "complaint"] as const;
export const appealKindSchema = z.enum(APPEAL_KINDS);
export type AppealKind = (typeof APPEAL_KINDS)[number];

export const APPEAL_ITEM_STATUSES = ["submitted", "upheld", "rejected"] as const;
export const appealItemStatusSchema = z.enum(APPEAL_ITEM_STATUSES);
export type AppealItemStatus = (typeof APPEAL_ITEM_STATUSES)[number];

// --- member-side report/block ------------------------------------------------------

/**
 * `POST /api/me/reports` — notice-and-action. The target is always a user
 * in the beta (`targetType` is explicit so message/conversation targets can
 * be added without a migration). Details are optional but capped; the API
 * rate-limits reports per member.
 */
export const reportRequestSchema = z.object({
  targetType: z.literal("user"),
  targetUserId: z.uuid(),
  category: reportCategorySchema,
  details: z.string().trim().min(1).max(REPORT_MAX_DETAILS_LENGTH).optional(),
});
export type ReportRequest = z.infer<typeof reportRequestSchema>;

/**
 * One report — the member's OWN report view only (list/detail). Status +
 * resolution + statement of reason; never the reporter's identity to the
 * reported member, never a public count. `appealStatus` is the fast path
 * on the report itself (the appeals table carries the full record).
 */
export const reportSchema = z.object({
  id: z.uuid(),
  category: reportCategorySchema,
  status: reportStatusSchema,
  createdAt: z.iso.datetime(),
  resolution: moderationActionSchema.nullable(),
  statementOfReason: z.string().nullable(),
  appealStatus: appealStatusSchema,
});
export type Report = z.infer<typeof reportSchema>;

export const reportListSchema = z.object({ reports: z.array(reportSchema) });
export type ReportList = z.infer<typeof reportListSchema>;

/**
 * `POST /api/me/blocks` {userId} / `DELETE /api/me/blocks/:userId`.
 * Blocking is bilateral-hiding: neither member appears in the other's
 * introductions, interests or messages. The block itself is never revealed
 * to the blocked member — the graceful absence IS the behavior (there is
 * no "blocked you" state anywhere in the protocol).
 */
export const blockRequestSchema = z.object({ userId: z.uuid() });
export type BlockRequest = z.infer<typeof blockRequestSchema>;

// --- moderation (admin-only) --------------------------------------------------------

/**
 * `POST /api/admin/reports/:id/action` — every action writes an append-only
 * `audit_log` entry (actor, target, action, payload, timestamp) and, for
 * member-affecting actions, stores the statement of reason.
 */
export const moderationActionRequestSchema = z.object({
  action: moderationActionSchema,
  /** Required for warning/suspension/ban; stored + shown to the member. */
  statementOfReason: z.string().trim().min(1).max(STATEMENT_MAX_LENGTH).optional(),
});
export type ModerationActionRequest = z.infer<typeof moderationActionRequestSchema>;

/**
 * The admin queue view: the report plus both member ids (internal — the
 * admin needs them to act; neither id is ever shown to the other member).
 */
export const moderationReportSchema = reportSchema.extend({
  reporterUserId: z.uuid(),
  targetUserId: z.uuid(),
  details: z.string().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
  reviewedByUserId: z.uuid().nullable(),
});
export type ModerationReport = z.infer<typeof moderationReportSchema>;

export const moderationReportListSchema = z.object({
  reports: z.array(moderationReportSchema),
});
export type ModerationReportList = z.infer<typeof moderationReportListSchema>;

/** `GET /api/admin/reports?status=` — the queue filter (optional). */
export const moderationReportListQuerySchema = z.object({
  status: reportStatusSchema.optional(),
});
export type ModerationReportListQuery = z.infer<typeof moderationReportListQuerySchema>;

/**
 * The admin resolution of an appeal/complaint (DSA Art. 20): upheld or
 * rejected, with a statement of reason for the member (Art. 17).
 */
export const appealResolutionRequestSchema = z.object({
  status: z.enum(["upheld", "rejected"]),
  statementOfReason: z.string().trim().min(1).max(STATEMENT_MAX_LENGTH),
});
export type AppealResolutionRequest = z.infer<typeof appealResolutionRequestSchema>;

/**
 * The member's notices — reports filed AGAINST them that produced a
 * member-affecting resolution (warning/suspension/ban). The wire shape is
 * the same report view: resolution + statement of reason (DSA Art. 17 —
 * the affected member must be told), never the reporter's identity, never
 * the report details.
 */
export const moderationNoticeListSchema = z.object({
  notices: z.array(reportSchema),
});
export type ModerationNoticeList = z.infer<typeof moderationNoticeListSchema>;

/**
 * The user's moderation status (suspension/ban are timestamps, not flags —
 * the record keeps WHEN, and revoking is a delete/restore of the marker).
 * Session validation refuses suspended/banned members (M5); the wire shape
 * is internal (admin view + session enforcement), never a public badge.
 */
export const moderationStatusSchema = z.object({
  suspendedAt: z.iso.datetime().nullable(),
  bannedAt: z.iso.datetime().nullable(),
});
export type ModerationStatus = z.infer<typeof moderationStatusSchema>;

// --- appeals & complaints (DSA Art. 20 internal complaint handling) -------------------

/** `POST /api/me/reports/:id/appeal` — appeal a resolution on own report. */
export const appealRequestSchema = z.object({
  details: z.string().trim().min(1).max(REPORT_MAX_DETAILS_LENGTH),
});
export type AppealRequest = z.infer<typeof appealRequestSchema>;

/** `POST /api/me/appeals` — a complaint about the service itself. */
export const complaintRequestSchema = z.object({
  details: z.string().trim().min(1).max(REPORT_MAX_DETAILS_LENGTH),
});
export type ComplaintRequest = z.infer<typeof complaintRequestSchema>;

/** One appeal/complaint record (member sees own; admin sees all). */
export const appealSchema = z.object({
  id: z.uuid(),
  kind: appealKindSchema,
  /** Null for complaints (not tied to a report). */
  reportId: z.uuid().nullable(),
  status: appealItemStatusSchema,
  details: z.string(),
  createdAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
  resolution: moderationActionSchema.nullable(),
  statementOfReason: z.string().nullable(),
});
export type Appeal = z.infer<typeof appealSchema>;

export const appealListSchema = z.object({ appeals: z.array(appealSchema) });
export type AppealList = z.infer<typeof appealListSchema>;

// --- transparency (aggregate only — DSA Art. 15 / spec §5) ------------------------------

/**
 * The annual transparency metrics — counts, shares and response times
 * only. NO per-member data, no rankings, no engagement metrics (spec
 * §2.2): every field is an aggregate over a period. The gender-balance
 * share is the spec §5 cohort metric (declared gender of active members),
 * published as a share, never as a list.
 */
export const transparencyMetricsSchema = z.object({
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  reportsReceived: z.number().int().min(0),
  reportsResolved: z.number().int().min(0),
  reportsDismissed: z.number().int().min(0),
  moderationActions: z.object({
    warning: z.number().int().min(0),
    suspension: z.number().int().min(0),
    ban: z.number().int().min(0),
    pauseInvites: z.number().int().min(0),
    resumeInvites: z.number().int().min(0),
  }),
  appealsReceived: z.number().int().min(0),
  appealsUpheld: z.number().int().min(0),
  /** Median days from report to first admin review; null with no data. */
  medianFirstResponseDays: z.number().nullable(),
  /** Declared-gender share of active members (the spec §5 metric). */
  genderBalance: z.object({
    women: z.number().int().min(0),
    men: z.number().int().min(0),
    nonbinary: z.number().int().min(0),
    undisclosed: z.number().int().min(0),
  }),
});
export type TransparencyMetrics = z.infer<typeof transparencyMetricsSchema>;

// --- data export (GDPR Art. 15/20) -------------------------------------------------------

/**
 * `GET /api/me/export` — every piece of personal data the product holds
 * about the member, as downloadable JSON (product decision 2026-12-26):
 * profile (all declarations incl. questionnaire/dealbreakers), account
 * metadata, own issued invites, photo metadata + the photo bytes (base64 —
 * the re-encoded, EXIF-stripped output), passkey metadata WITHOUT secrets
 * (public keys are public by design but are omitted anyway), own
 * conversations + the shared threads, own reports, notification
 * preferences. No other member's private data: counterparts appear only
 * behind the introduction privacy floor.
 */
export const exportPhotoSchema = z.object({
  id: z.uuid(),
  contentType: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  sizeBytes: z.number().int(),
  createdAt: z.iso.datetime(),
  /** The stored (re-encoded, EXIF-stripped) bytes, base64-encoded. */
  data: z.string(),
});
export type ExportPhoto = z.infer<typeof exportPhotoSchema>;

export const exportPasskeySchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type ExportPasskey = z.infer<typeof exportPasskeySchema>;

/**
 * Web push subscription metadata (M6) — endpoint + createdAt, WITHOUT the
 * subscription keys (same posture as passkeys: metadata, never secrets).
 */
export const exportPushSubscriptionSchema = z.object({
  endpoint: z.string(),
  createdAt: z.iso.datetime(),
});
export type ExportPushSubscription = z.infer<typeof exportPushSubscriptionSchema>;

export const exportInviteSchema = z.object({
  code: z.string(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  redeemedAt: z.iso.datetime().nullable(),
});
export type ExportInvite = z.infer<typeof exportInviteSchema>;

/**
 * One exported conversation: the lifecycle fields, the counterpart behind
 * the SAME privacy floor as introductions (never their private data) and
 * the shared thread. The thread is joint content — the export is of the
 * member's data, and the conversation is theirs too.
 */
export const exportConversationSchema = z.object({
  id: z.uuid(),
  status: conversationStatusSchema,
  openedAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  lastActivityAt: z.iso.datetime(),
  withUser: introductionCandidateSchema,
  messages: z.array(messageSchema),
});
export type ExportConversation = z.infer<typeof exportConversationSchema>;

export const exportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: z.object({
    id: z.uuid(),
    email: z.string(),
    locale: z.string(),
    createdAt: z.iso.datetime(),
    /** Resting-mode marker (IDEAS.MD idea 6): when a fixed pause ends. */
    restingUntil: z.iso.datetime().nullable(),
    /** The open-ended pause is active (resting with no end date). */
    restingIndefinitely: z.boolean(),
  }),
  /** The full bower — null when never opened. */
  profile: profileSchema.nullable(),
  photos: z.array(exportPhotoSchema),
  passkeys: z.array(exportPasskeySchema),
  pushSubscriptions: z.array(exportPushSubscriptionSchema),
  invites: z.array(exportInviteSchema),
  conversations: z.array(exportConversationSchema),
  reports: z.array(reportSchema),
  notificationPreferences: z.object({
    newMatch: z.boolean(),
    newMessage: z.boolean(),
    quietHoursEnabled: z.boolean(),
  }),
});
export type ExportData = z.infer<typeof exportSchema>;

// --- exit feedback (optional, anonymous — "why are you leaving?") ---------------

/**
 * The stable reason keys of the optional exit question shown during account
 * erasure (product decision 2026-12-28). Fixed keys, deliberately: no free
 * text — an answer can never contain sensitive content, and the product's
 * declared-only posture (spec §2.2) keeps a departure a departure, not a
 * data point about a person.
 */
export const EXIT_FEEDBACK_REASONS = [
  "foundSomeone",
  "notLookingAnymore",
  "privacyConcerns",
  "tooQuiet",
  "tooMuchNoise",
  "somethingElse",
] as const;

export const exitFeedbackReasonSchema = z.enum(EXIT_FEEDBACK_REASONS);
export type ExitFeedbackReason = z.infer<typeof exitFeedbackReasonSchema>;

/**
 * `POST /api/exit-feedback { reasons }` — the optional "why are you
 * leaving?" step of erasure. Session-guarded (members only, anti-spam) but
 * stored WITHOUT any member link: one anonymous row per selected reason per
 * departure (reason + day), never in the export, never tied to a person.
 * An empty array means the member skipped the question — and feedback
 * never blocks or delays erasure.
 */
export const exitFeedbackRequestSchema = z.object({
  reasons: z.array(exitFeedbackReasonSchema),
});
export type ExitFeedbackRequest = z.infer<typeof exitFeedbackRequestSchema>;
