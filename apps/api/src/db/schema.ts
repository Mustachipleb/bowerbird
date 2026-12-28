import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import type {
  Attraction,
  Dealbreakers,
  ExitFeedbackReason,
  Language,
  Questionnaire,
  SharedPrompt,
  WhyBullet,
} from "@bowerbird/contracts";

/**
 * Schema baseline — M1 identity (users, sessions, magic links, invites,
 * WebAuthn, intake, audit log) + M2 bower declarations (profiles, photos)
 * + M3 matching (daily introductions, interests, matches) + M4
 * conversation (conversations, messages, notification preferences) + M5
 * trust (blocks, reports, appeals; user moderation markers).
 * See docs/architecture.md §8.
 *
 * Privacy posture baked in from the first schema (HANDOFF §8, spec §6.1):
 * - Secrets at rest are hashes, never plaintext (session tokens, magic-link
 *   tokens, WebAuthn public keys are fine — they are public by design).
 * - `users.deleted_at` marks GDPR erasure without breaking referential
 *   history; export/delete jobs (M5) build on it.
 * - No behavioural/metrics columns anywhere (spec §2.2): nothing here can
 *   feed a like-count, ranking or completion score.
 * - The intake form has NO queue-position column — spec §3.1 says none may
 *   exist, and the schema enforces that structurally.
 */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stored lowercase-normalized by the application layer. */
    email: text("email").notNull(),
    locale: text("locale").notNull().default("nl"),
    role: text("role").notNull().default("member"),
    /** Trust & safety: paused invite budget (spec §3.1 — e.g. invitee banned
     *  for serious abuse). Toggled by admins only (M5 moderation tooling). */
    invitePaused: boolean("invite_paused").notNull().default(false),
    /** Trust & safety (M5): moderation markers. A ban/suspension is a
     *  timestamp (the record keeps WHEN); session validation refuses
     *  suspended/banned members. Revoking clears the marker — never a
     *  public badge or count (spec §2.2). */
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    bannedAt: timestamp("banned_at", { withTimezone: true }),
    /** Resting mode (IDEAS.MD idea 6, approved 2026-12-28): a member-chosen
     *  pause — while `resting_until` is in the future (or
     *  `resting_indefinitely` is set) the member is not scheduled for daily
     *  introduction sets and does not appear as a candidate. Not a
     *  moderation marker (sessions, matches and conversations stay
     *  untouched); resuming clears both. Never a metric (spec §2.2 — no
     *  duration counters, no "days rested"). The open-ended pause
     *  (product decision 2026-12-28) is the boolean; a fixed rest is the
     *  timestamp; the two are never both set. */
    restingUntil: timestamp("resting_until", { withTimezone: true }),
    restingIndefinitely: boolean("resting_indefinitely").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Soft erasure marker (GDPR); hard delete + export jobs arrive in M5. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("users_email_key").on(table.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 hash of the cookie token — the token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_key").on(table.tokenHash),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Normalized 16-char base32 code (packages/contracts invites.ts). */
    code: text("code").notNull(),
    /** Inviter (vouching, spec §3.1). Null for genesis/admin-seeded codes —
     *  those are not charged to any member's budget. */
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    redeemedById: uuid("redeemed_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invites_code_key").on(table.code),
    index("invites_created_by_id_idx").on(table.createdById),
  ],
);

export const magicLinks = pgTable(
  "magic_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** SHA-256 hash of the emailed token — plaintext exists only in the email. */
    tokenHash: text("token_hash").notNull(),
    /** "create_account" (invite redemption) or "login" (existing member). */
    purpose: text("purpose").notNull(),
    email: text("email").notNull(),
    locale: text("locale").notNull().default("nl"),
    /** Set for account-creation links: the invite this redemption belongs to.
     *  Consumed atomically with the link (spec §3.1: bound to inviter). */
    inviteId: uuid("invite_id").references(() => invites.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("magic_links_token_hash_key").on(table.tokenHash),
    index("magic_links_expires_at_idx").on(table.expiresAt),
  ],
);

export const webauthnCredentials = pgTable(
  "webauthn_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Base64url credential id from the authenticator. */
    credentialId: text("credential_id").notNull(),
    /** Base64url-encoded COSE public key. */
    publicKey: text("public_key").notNull(),
    /** Signature counter (anti-cloning; 0 when the authenticator omits it). */
    signCount: bigint("sign_count", { mode: "number" }).notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("webauthn_credentials_credential_id_key").on(table.credentialId)],
);

/**
 * Curated-intake interest form (spec §3.1). `gender` exists solely for
 * cohort-balance decisions — a purpose-limited, explicitly declared use of
 * special-category data; the UI states that next to the field.
 *
 * There is deliberately NO position/queue column: spec §3.1 forbids
 * waitlist positions, and the schema makes one impossible.
 */
export const intakeRequests = pgTable(
  "intake_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    locale: text("locale").notNull(),
    /** Self-declared, coarse — never precise geolocation (spec §3). */
    city: text("city").notNull(),
    gender: text("gender").notNull(),
    /** pending → accepted/declined by admins; decisions communicated by email. */
    status: text("status").notNull().default("pending"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("intake_requests_status_idx").on(table.status)],
);

/**
 * The bower — profile declarations (M2, spec §4.1/§4.2). 1:1 with users and
 * optional by design: every field is nullable (or an empty structured value)
 * because the profile is built up over weeks, and nothing here can feed a
 * completeness score. Gender/pronouns/attraction are special-category data
 * (GDPR Art. 9) — optional, with "undisclosed" available. Enum values are
 * validated at the application layer (zod contracts); columns stay text/
 * jsonb, following the M1 convention.
 */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  gender: text("gender"),
  /** Free-text self-description for genders outside the buckets. */
  genderNote: text("gender_note"),
  pronouns: text("pronouns"),
  attraction: jsonb("attraction")
    .$type<Attraction[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  /** Spoken languages (M3, product decision 2026-12-26): `[]` = undeclared —
   *  matching then falls back to `users.locale` as a single declared
   *  language. Never inferred from behaviour (spec §4.2). */
  languages: jsonb("languages")
    .$type<Language[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  intent: text("intent"),
  relationshipStyle: text("relationship_style"),
  /** Declaration data for mutual age-range matching — not date of birth. */
  birthYear: integer("birth_year"),
  /** Self-declared, coarse — never precise geolocation (spec §3). */
  city: text("city"),
  bio: text("bio"),
  ageRangeMin: integer("age_range_min"),
  ageRangeMax: integer("age_range_max"),
  dealbreakers: jsonb("dealbreakers")
    .$type<Dealbreakers>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  questionnaire: jsonb("questionnaire")
    .$type<Questionnaire>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Member photos (M2). `storage_key` points at the driver-managed artifact
 * (a relative path under the local driver root, or an S3 object key) — keys
 * are generated server-side and never taken from client input. Width/height/
 * sizeBytes describe the re-encoded, EXIF-stripped output (architecture §4).
 */
export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("photos_user_id_idx").on(table.userId)],
);

/**
 * Formed matches (M3, spec §4.3): both members said yes. Stored as an
 * ordered pair (`user_low_id < user_high_id`, DB-enforced) with a unique
 * constraint — one match per member pair, ever. `status` exists so M4/M5
 * can close a match without a migration; M3 only ever writes "active".
 *
 * A match is silent to both sides until formed, and nothing here reveals
 * who declined: the counterpart of a non-match never appears anywhere
 * (spec §4.3: "if not, nothing is revealed to either side").
 */
export const matches = pgTable(
  "matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userLowId: uuid("user_low_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userHighId: uuid("user_high_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    matchedAt: timestamp("matched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("matches_pair_key").on(table.userLowId, table.userHighId),
    check("matches_ordered_pair_check", sql`${table.userLowId} < ${table.userHighId}`),
  ],
);

/**
 * Interests — bilateral opt-in, "yes" only (spec §2/§4.3). The row's
 * existence IS the yes: there is no status column, no "pass" and no
 * rejection anywhere in the protocol. Pending = row exists and
 * `expires_at` is in the future; an expired row without a reciprocal yes
 * is a neutral round closure ("no match this round") shown to the sender
 * only — recipients are never told about a pending interest.
 *
 * `match_id` links the interest to the match a reciprocal yes formed, so
 * round history stays exact even when the same pair interacts again in a
 * later round (an expired round must not be re-marked as matched). It is
 * an outcome link, not a status. Receiving an interest never boosts the
 * recipient's exposure (spec §5) — nothing here is an input to scheduling.
 */
export const interests = pgTable(
  "interests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Europe/Brussels day of sending — one outgoing interest per member per day. */
    day: date("day").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    matchId: uuid("match_id").references(() => matches.id, { onDelete: "set null" }),
  },
  (table) => [
    // At most one outgoing interest per member per day (DB-enforced, TODO P1-1).
    uniqueIndex("interests_from_user_id_day_key").on(table.fromUserId, table.day),
    // Reciprocity lookups ("did X say yes to me?") and the expiry job.
    index("interests_to_user_id_idx").on(table.toUserId),
    index("interests_expires_at_idx").on(table.expiresAt),
  ],
);

/**
 * Daily introduction sets (M3, spec §4.2/§4.3): what each member was shown
 * on one Europe/Brussels calendar day, with the internal alignment band
 * (a scheduler input — never sent to clients, never a score, spec §2.2)
 * and the why-bullets (concrete shared declarations) rendered on the card.
 *
 * This table IS the exposure ledger: "how often has a candidate been
 * shown" is a COUNT of rows per candidate — no separate fairness ledger,
 * no public metric columns. Under-shown members are scheduled first, so
 * fair exposure needs no extra state (TODO P1-1/P1-2 decision).
 */
export const dailyIntroductions = pgTable(
  "daily_introductions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    viewerUserId: uuid("viewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Europe/Brussels calendar day — one set per member per day (idempotent). */
    day: date("day").notNull(),
    /** Internal alignment band (spec §4.2) — never crosses the API boundary. */
    alignmentBand: text("alignment_band").notNull(),
    /** Why-bullets (contracts matching.ts `whyBulletSchema`), min 1 per card. */
    why: jsonb("why")
      .$type<WhyBullet[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Idempotent generation: a member is shown a candidate at most once per day.
    uniqueIndex("daily_introductions_viewer_candidate_day_key").on(
      table.viewerUserId,
      table.candidateUserId,
      table.day,
    ),
    // "Today's set for this viewer" lookups.
    index("daily_introductions_viewer_day_idx").on(table.viewerUserId, table.day),
    // Exposure counts per candidate (fair-exposure scheduler, under-shown first).
    index("daily_introductions_candidate_user_id_idx").on(table.candidateUserId),
  ],
);

/**
 * Conversations (M4, spec §4.5): one per formed match, opened silently when
 * the match forms. The lifecycle is `active` → `closed` (one-tap graceful
 * close by either member — neutral, templated, final) or `active` →
 * `archived` (30 days dormant, or a member archives it) → `active`
 * (restore). Deliberately minimal:
 * - No read receipts, no online status, no typing state — no column here
 *   could carry them (spec §4.5).
 * - No "who closed": the close is neutral for both sides and the record
 *   keeps no blame (the template key is a constant).
 * - `last_activity_at` is the archive job's only inactivity clock — a send
 *   or a restore; nothing behavioural.
 */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Last send or restore — the archive job's inactivity clock. */
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    /** Deterministic opener scaffold (contracts conversation.ts), or null. */
    prompt: jsonb("prompt").$type<SharedPrompt | null>(),
    /** The fixed neutral close template — there is exactly one, and no owner. */
    closeTemplateKey: text("close_template_key"),
  },
  (table) => [
    // One conversation per match, ever (idempotent opening).
    uniqueIndex("conversations_match_id_key").on(table.matchId),
    // The archive job scans active conversations by inactivity.
    index("conversations_status_last_activity_idx").on(table.status, table.lastActivityAt),
  ],
);

/**
 * Messages (M4): plain text, one sender, a timestamp. The row is the
 * message and nothing else — no read state, no delivery state, no
 * reactions (spec §4.5). Body length is application-validated
 * (1–2000 chars, trimmed); the column stays text.
 */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Thread rendering (oldest first) and the per-conversation scan.
    index("messages_conversation_id_created_at_idx").on(table.conversationId, table.createdAt),
    index("messages_sender_id_idx").on(table.senderId),
  ],
);

/**
 * Notification preferences (M4, product decision 2026-12-26): opt-in,
 * default **off**, per user and per event type. The only event types that
 * exist are "new match" and "new message" — there is no "liked you", no
 * reminder and no re-engagement row to toggle, so none can ever be sent.
 * Rows are created lazily (absent = both false).
 */
export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  newMatch: boolean("new_match").notNull().default(false),
  newMessage: boolean("new_message").notNull().default(false),
  // Quiet hours (character pass P6-8, TODO P6-8): courtesy delivery
  // window for the two opt-in events only (22:00–08:00 Europe/Brussels).
  // Default off; auth/security mail is never held by this flag.
  quietHoursEnabled: boolean("quiet_hours_enabled").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Web push subscriptions (M6, TODO P4-2): one row per browser
 * PushSubscription a member has opted into. `p256dh`/`auth` are the
 * subscription keys the push service needs to encrypt payloads — stored
 * server-side and never returned by any endpoint (the contracts' view is
 * endpoint + createdAt only). Push follows the same per-event opt-in as
 * email; endpoints are removed on 404/410 (expired), on unsubscribe and
 * on account erasure. No payload content is stored anywhere here.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The push service endpoint URL — unique: re-subscribing the same
     *  endpoint refreshes the keys instead of duplicating the row. */
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_key").on(table.endpoint),
    index("push_subscriptions_user_id_idx").on(table.userId),
  ],
);

/**
 * Append-only audit log (architecture §4): admin/moderation actions. No
 * update/delete path exists in the application layer; M5 moderation writes
 * here as well.
 */
export const auditLog = pgTable("audit_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  payload: jsonb("payload").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Blocks (M5, spec §3): one member blocks another. The pair is unique and
 * self-blocking is rejected by the check. A block is **bilateral-hiding**:
 * neither member appears in the other's introductions, interests or
 * messages — and the block itself is never revealed to the blocked member
 * (the graceful absence IS the behavior; there is no "blocked you" state
 * anywhere in the protocol, so there is nothing to leak). Blocking also
 * closes any existing conversation between the pair, neutrally (the same
 * graceful template — a block never surfaces as a blame or a reason).
 */
export const blocks = pgTable(
  "blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blocks_pair_key").on(table.blockerId, table.blockedId),
    check("blocks_not_self_check", sql`${table.blockerId} <> ${table.blockedId}`),
    // "Who did I block?" and "who blocked me?" lookups (symmetric hiding).
    index("blocks_blocker_id_idx").on(table.blockerId),
    index("blocks_blocked_id_idx").on(table.blockedId),
  ],
);

/**
 * Reports (M5 — notice-and-action, DSA Art. 16): a member reports another
 * member. The row is internal: the reported member never sees the report,
 * the reporter's identity never crosses to them, and there are **no public
 * counts** anywhere (spec §2.2). `resolution`/`statementOfReason` are the
 * DSA Art. 17 record — every action that affects a member carries a
 * statement of reason, stored here and shown to the affected member.
 * `appealStatus` is the fast path on the report; the `appeals` table
 * carries the full record (appeals AND Art. 20 complaints, one flow).
 */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "user" in the beta — explicit so message/conversation targets can
     *  be added without a migration. */
    targetType: text("target_type").notNull().default("user"),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    details: text("details"),
    status: text("status").notNull().default("pending"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedById: uuid("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    /** The moderation action taken (contracts MODERATION_ACTIONS), or null. */
    resolution: text("resolution"),
    /** DSA Art. 17 — the statement of reason shown to the affected member. */
    statementOfReason: text("statement_of_reason"),
    appealStatus: text("appeal_status").notNull().default("none"),
    appealedAt: timestamp("appealed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The admin queue scans by status; "my reports" scans by reporter.
    index("reports_status_idx").on(table.status),
    index("reports_reporter_id_idx").on(table.reporterId),
    index("reports_target_user_id_idx").on(table.targetUserId),
  ],
);

/**
 * Appeals & complaints (M5 — DSA Art. 20 internal complaint handling). One
 * table, two kinds: `appeal` (against a moderation decision, tied to a
 * report) and `complaint` (about the service itself, no report needed).
 * Every record gets a resolution and a statement of reason (Art. 17).
 */
export const appeals = pgTable(
  "appeals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null for complaints — only appeals are tied to a report. */
    reportId: uuid("report_id").references(() => reports.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    details: text("details").notNull(),
    status: text("status").notNull().default("submitted"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedById: uuid("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    resolution: text("resolution"),
    statementOfReason: text("statement_of_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("appeals_status_idx").on(table.status),
    index("appeals_user_id_idx").on(table.userId),
  ],
);

/**
 * Exit feedback (product decision 2026-12-28): the optional "why are you
 * leaving?" step of erasure, stored ANONYMOUSLY — one row per selected
 * reason per departure (reason + day). No user id, no session reference,
 * no free text: the answer informs the product without becoming data about
 * a person (spec §2.2 declared-only posture). Never exported, never joined
 * to a member; skipping the question stores nothing.
 */
export const exitFeedback = pgTable(
  "exit_feedback",
  {
    reason: text("reason").$type<ExitFeedbackReason>().notNull(),
    day: date("day", { mode: "string" }).notNull(),
  },
  (table) => [index("exit_feedback_reason_idx").on(table.reason)],
);

// Type helpers for the M1 tables.
export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type MagicLink = typeof magicLinks.$inferSelect;
export type WebauthnCredential = typeof webauthnCredentials.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type IntakeRequest = typeof intakeRequests.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;

// Type helpers for the M2 tables.
export type Profile = typeof profiles.$inferSelect;
export type Photo = typeof photos.$inferSelect;

// Type helpers for the M3 tables.
export type Match = typeof matches.$inferSelect;
export type Interest = typeof interests.$inferSelect;
export type DailyIntroduction = typeof dailyIntroductions.$inferSelect;

// Type helpers for the M4 tables.
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type NotificationPreferences = typeof notificationPreferences.$inferSelect;

// Type helpers for the M6 tables.
export type PushSubscription = typeof pushSubscriptions.$inferSelect;

// Type helpers for the M5 tables.
export type Block = typeof blocks.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type Appeal = typeof appeals.$inferSelect;
export type ExitFeedbackRow = typeof exitFeedback.$inferSelect;
