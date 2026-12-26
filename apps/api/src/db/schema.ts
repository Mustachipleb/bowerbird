import {
  bigint,
  boolean,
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

import type { Attraction, Dealbreakers, Questionnaire } from "@bowerbird/contracts";

/**
 * Schema baseline — M1 identity (users, sessions, magic links, invites,
 * WebAuthn, intake, audit log) + M2 bower declarations (profiles, photos).
 * Matching arrives in M3; see docs/architecture.md §8.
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
