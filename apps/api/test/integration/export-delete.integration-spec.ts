import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { Test } from "@nestjs/testing";
import { type INestApplication, ServiceUnavailableException } from "@nestjs/common";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import * as schema from "../../src/db/schema.js";
import { ExportService } from "../../src/export/export.service.js";
import {
  HousekeepingService,
  INTAKE_RETENTION_DAYS,
} from "../../src/housekeeping/housekeeping.service.js";
import { MemberDirectoryService } from "../../src/members/member-directory.service.js";
import type { StorageDriver } from "../../src/photos/storage.js";
import { exportSchema } from "@bowerbird/contracts";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * Data-rights integration tests (TODO P3-4, GDPR Art. 15/17) — the export
 * and the account erasure over real HTTP against a real Postgres (full app
 * stack; local photo storage under STORAGE_LOCAL_DIR).
 *
 * Covers: export COMPLETENESS (every section present and contract-shaped,
 * photo bytes round-trip, passkeys + push subscriptions WITHOUT secrets,
 * the counterpart behind the privacy floor, ghost-rule drop), the 401 for
 * anonymous callers, the erasure cleanup (sessions/passkeys/push
 * subscriptions revoked, photo artifacts + rows gone,
 * profile cleared, magic links purged, invite references nulled), the
 * anonymised email releasing the address for re-registration, retained
 * safety records (reports + audit), the storage-outage abort (nothing
 * commits, retry-safe), and the intake retention ceiling.
 */

interface Member {
  userId: string;
  email: string;
  cookie: string;
}

describe("Data rights: export + erasure (integration)", () => {
  let app: INestApplication;
  let pool: Pool;

  beforeAll(async () => {
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
  });

  afterAll(async () => {
    await pool?.end();
    await app?.close();
  });

  /** A user + a valid session row; returns the session cookie header value. */
  async function member(email: string): Promise<Member> {
    const { rows } = await pool.query(`INSERT INTO users (email) VALUES ($1) RETURNING id`, [
      email,
    ]);
    const userId = rows[0].id as string;
    const token = newSessionToken();
    await pool.query(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [
      userId,
      hashToken(token),
      new Date(Date.now() + 86_400_000),
    ]);
    return { userId, email, cookie: `bb_session=${token}` };
  }

  const http = () => request(app.getHttpServer());
  const withSession = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    del: (url: string) => http().delete(url).set("Cookie", cookie),
  });

  /** A photo row + the artifact bytes on local storage; returns the bytes. */
  async function seedPhoto(
    userId: string,
    body: Buffer,
  ): Promise<{ photoId: string; storageKey: string }> {
    const photoId = randomUUID();
    const storageKey = `photos/${userId}/${photoId}.jpg`;
    const dir = path.dirname(path.join(process.env.STORAGE_LOCAL_DIR ?? "", storageKey));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(process.env.STORAGE_LOCAL_DIR ?? "", storageKey), body);
    await pool.query(
      `INSERT INTO photos (id, user_id, storage_key, content_type, width, height, size_bytes)
       VALUES ($1, $2, $3, 'image/jpeg', 8, 8, $4)`,
      [photoId, userId, storageKey, body.length],
    );
    return { photoId, storageKey };
  }

  async function artifactExists(storageKey: string): Promise<boolean> {
    try {
      await readFile(path.join(process.env.STORAGE_LOCAL_DIR ?? "", storageKey));
      return true;
    } catch {
      return false;
    }
  }

  async function count(table: string, column: string, value: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} = $1`,
      [value],
    );
    return rows[0].n as number;
  }

  let alice!: Member;
  let bob!: Member;

  beforeEach(async () => {
    alice = await member(`alice-${randomUUID()}@example.org`);
    bob = await member(`bob-${randomUUID()}@example.org`);
  });

  it("exports everything the product holds about the member (contract-shaped)", async () => {
    // The full bower — declarations, special-category included.
    await pool.query(
      `INSERT INTO profiles (user_id, gender, pronouns, attraction, languages, intent,
                              relationship_style, birth_year, city, bio,
                              age_range_min, age_range_max, dealbreakers, questionnaire)
       VALUES ($1, 'woman', 'she/her', '["men"]'::jsonb, '["nl"]'::jsonb, 'relationship',
               'monogamous', 1990, 'Gent', 'Bio text', 30, 45,
               '{"smoking": {"habit": "non_smoker"}}'::jsonb, '{"values": ["honesty"]}'::jsonb)`,
      [alice.userId],
    );
    const photoBytes = Buffer.from(`fake-jpeg-bytes-${randomUUID()}`);
    const photo = await seedPhoto(alice.userId, photoBytes);

    // Passkey metadata (the secret-ish public key must NOT cross the wire).
    await pool.query(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, sign_count)
       VALUES ($1, $2, $3, 3)`,
      [alice.userId, `cred-${randomUUID()}`, "cG9wdWJrZXk="],
    );
    // An own invite + an outstanding magic link (carries the address).
    const inviteCode = `INV${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
    await pool.query(`INSERT INTO invites (code, created_by_id, expires_at) VALUES ($1, $2, $3)`, [
      inviteCode,
      alice.userId,
      new Date(Date.now() + 7 * 86_400_000),
    ]);
    await pool.query(
      `INSERT INTO magic_links (token_hash, purpose, email, expires_at)
       VALUES ($1, 'login', $2, $3)`,
      [`hash-${randomUUID()}`, alice.email, new Date(Date.now() + 3_600_000)],
    );
    // A formed match → conversation with a shared thread + the counterpart.
    const [low, high] = [alice.userId, bob.userId].sort();
    const { rows: matchRows } = await pool.query(
      `INSERT INTO matches (user_low_id, user_high_id) VALUES ($1, $2) RETURNING id`,
      [low, high],
    );
    const matchId = matchRows[0].id as string;
    const { rows: convRows } = await pool.query(
      `INSERT INTO conversations (match_id) VALUES ($1) RETURNING id`,
      [matchId],
    );
    const conversationId = convRows[0].id as string;
    await pool.query(
      `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)`,
      [conversationId, alice.userId, "Hello there"],
    );
    await pool.query(
      `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)`,
      [conversationId, bob.userId, "Hi!"],
    );
    // An own report (resolved, with the statement) + preferences.
    await pool.query(
      `INSERT INTO reports (reporter_id, target_user_id, category, details, status,
                            resolution, statement_of_reason, appeal_status)
       VALUES ($1, $2, 'harassment', 'details', 'resolved', 'warning', 'We warned them.', 'none')`,
      [alice.userId, bob.userId],
    );
    await pool.query(
      `INSERT INTO notification_preferences (user_id, new_match, new_message)
       VALUES ($1, true, false)`,
      [alice.userId],
    );
    // A web push subscription (M6) — the export carries its METADATA only.
    const pushEndpoint = `https://push.example.org/send/export-${randomUUID()}`;
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4)`,
      [alice.userId, pushEndpoint, "p256dh-secret", "auth-secret"],
    );

    const res = await withSession(alice.cookie).get("/api/me/export").expect(200);
    // Contract conformance is the assertion — everything below is content.
    const parsed = exportSchema.parse(res.body);

    expect(parsed.account).toMatchObject({ id: alice.userId, locale: "nl" });
    expect(parsed.profile?.gender).toBe("woman");
    expect(parsed.profile?.pronouns).toBe("she/her");
    expect(parsed.profile?.dealbreakers).toEqual({ smoking: { habit: "non_smoker" } });
    expect(parsed.profile?.questionnaire).toEqual({ values: ["honesty"] });

    // Photo bytes round-trip exactly (the stored, EXIF-stripped artifact).
    expect(parsed.photos).toHaveLength(1);
    const exportedPhoto = parsed.photos[0] as (typeof parsed.photos)[number];
    expect(exportedPhoto.id).toBe(photo.photoId);
    expect(Buffer.from(exportedPhoto.data, "base64").equals(photoBytes)).toBe(true);

    // Passkeys: metadata only — no credential id, no public key, no counter.
    expect(parsed.passkeys).toHaveLength(1);
    const exportedPasskey = parsed.passkeys[0] as (typeof parsed.passkeys)[number];
    expect(Object.keys(exportedPasskey).sort()).toEqual(["createdAt", "id", "lastUsedAt"]);

    // Push subscriptions: metadata only — no p256dh, no auth secret.
    expect(parsed.pushSubscriptions).toHaveLength(1);
    const exportedPush = parsed.pushSubscriptions[0] as (typeof parsed.pushSubscriptions)[number];
    expect(Object.keys(exportedPush).sort()).toEqual(["createdAt", "endpoint"]);
    expect(exportedPush.endpoint).toBe(pushEndpoint);

    // Own invites only.
    expect(parsed.invites.map((invite) => invite.code)).toEqual([inviteCode]);

    // The conversation: counterpart behind the privacy floor + the thread.
    expect(parsed.conversations).toHaveLength(1);
    const exported = parsed.conversations[0] as (typeof parsed.conversations)[number];
    expect(exported.id).toBe(conversationId);
    expect(exported.withUser.userId).toBe(bob.userId);
    // The floor: no email, no dealbreakers, no raw questionnaire on the view.
    expect(Object.keys(exported.withUser).sort()).toEqual([
      "bio",
      "birthYear",
      "city",
      "gender",
      "languages",
      "photoIds",
      "pronouns",
      "userId",
    ]);
    expect(exported.messages.map((message) => message.body)).toEqual(["Hello there", "Hi!"]);

    // Own report + preferences.
    expect(parsed.reports).toHaveLength(1);
    expect(parsed.reports[0]).toMatchObject({
      category: "harassment",
      status: "resolved",
      resolution: "warning",
      statementOfReason: "We warned them.",
    });
    expect(parsed.notificationPreferences).toEqual({
      newMatch: true,
      newMessage: false,
      quietHoursEnabled: false,
    });
  });

  it("drops conversations whose counterpart was erased (ghost rule)", async () => {
    const [low, high] = [alice.userId, bob.userId].sort();
    const { rows: matchRows } = await pool.query(
      `INSERT INTO matches (user_low_id, user_high_id) VALUES ($1, $2) RETURNING id`,
      [low, high],
    );
    await pool.query(`INSERT INTO conversations (match_id) VALUES ($1)`, [matchRows[0].id]);
    await pool.query(`UPDATE users SET deleted_at = now() WHERE id = $1`, [bob.userId]);

    const res = await withSession(alice.cookie).get("/api/me/export").expect(200);
    expect(res.body.conversations).toEqual([]);
  });

  it("answers 401 for an anonymous export", async () => {
    await http().get("/api/me/export").expect(401);
  });

  it("rate-limits the export hard (3/hour per member)", async () => {
    for (let i = 0; i < 3; i++) {
      await withSession(alice.cookie).get("/api/me/export").expect(200);
    }
    const fourth = await withSession(alice.cookie).get("/api/me/export").expect(429);
    expect(fourth.body.code).toBe("rate_limited");
  });

  it("erases the account completely, retaining only the anonymised safety record", async () => {
    const photoBytes = Buffer.from(`erase-me-${randomUUID()}`);
    const photo = await seedPhoto(alice.userId, photoBytes);
    await pool.query(`INSERT INTO profiles (user_id, gender) VALUES ($1, 'man')`, [alice.userId]);
    await pool.query(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key)
       VALUES ($1, $2, 'cG9w')`,
      [alice.userId, `cred-${randomUUID()}`],
    );
    const { rows: emailRows } = await pool.query(`SELECT email FROM users WHERE id = $1`, [
      alice.userId,
    ]);
    const originalEmail = emailRows[0].email as string;
    await pool.query(
      `INSERT INTO magic_links (token_hash, purpose, email, expires_at)
       VALUES ($1, 'login', $2, $3)`,
      [`hash-${randomUUID()}`, originalEmail, new Date(Date.now() + 3_600_000)],
    );
    await pool.query(`INSERT INTO invites (code, created_by_id, expires_at) VALUES ($1, $2, $3)`, [
      `INV${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`,
      alice.userId,
      new Date(Date.now() + 7 * 86_400_000),
    ]);
    await pool.query(
      `INSERT INTO interests (from_user_id, to_user_id, day, expires_at)
       VALUES ($1, $2, '2026-12-27', $3)`,
      [alice.userId, bob.userId, new Date(Date.now() + 86_400_000)],
    );
    await pool.query(
      `INSERT INTO reports (reporter_id, target_user_id, category, details, status,
                            resolution, statement_of_reason)
       VALUES ($1, $2, 'harassment', 'x', 'resolved', 'warning', 'Warned.')`,
      [alice.userId, bob.userId],
    );
    await pool.query(`INSERT INTO notification_preferences (user_id) VALUES ($1)`, [alice.userId]);
    // Device credentials go with the account (M6 push subscriptions).
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4)`,
      [alice.userId, `https://push.example.org/send/erase-${randomUUID()}`, "pk", "auth"],
    );

    await withSession(alice.cookie).del("/api/me").expect(204);

    // The session is dead: the same cookie is a plain 401 everywhere.
    await withSession(alice.cookie).get("/api/me/export").expect(401);

    // Revoked + removed rows.
    expect(await count("sessions", "user_id", alice.userId)).toBe(0);
    expect(await count("webauthn_credentials", "user_id", alice.userId)).toBe(0);
    expect(await count("magic_links", "email", originalEmail)).toBe(0);
    expect(await count("notification_preferences", "user_id", alice.userId)).toBe(0);
    expect(await count("push_subscriptions", "user_id", alice.userId)).toBe(0);
    expect(await count("profiles", "user_id", alice.userId)).toBe(0);
    expect(await count("photos", "user_id", alice.userId)).toBe(0);
    expect(await count("interests", "from_user_id", alice.userId)).toBe(0);
    // The artifact is gone with the row (no orphaned bytes).
    expect(await artifactExists(photo.storageKey)).toBe(false);
    // Invite vouching reference nulled — the code survives, unlinked.
    expect(await count("invites", "created_by_id", alice.userId)).toBe(0);

    // The account: soft-deleted marker + anonymised address.
    const { rows: userRows } = await pool.query(
      `SELECT email, deleted_at FROM users WHERE id = $1`,
      [alice.userId],
    );
    expect(userRows[0].deleted_at).not.toBeNull();
    expect(userRows[0].email).toBe(`erased:${alice.userId}@erased.invalid`);

    // Retained, anonymised: the report (safety record) + the audit entry.
    expect(await count("reports", "reporter_id", alice.userId)).toBe(1);
    const { rows: auditRows } = await pool.query(
      `SELECT action FROM audit_log WHERE target_id = $1 AND action = 'account_erased'`,
      [alice.userId],
    );
    expect(auditRows).toHaveLength(1);

    // The address is RELEASED: re-registration with it works (the unique
    // key no longer holds it — no 500, no conflict).
    await expect(
      pool.query(`INSERT INTO users (email) VALUES ($1) RETURNING id`, [originalEmail]),
    ).resolves.toBeTruthy();
  });

  it("aborts the erasure when storage is unavailable (nothing commits, retry-safe)", async () => {
    const photo = await seedPhoto(alice.userId, Buffer.from(`stuck-${randomUUID()}`));
    const failingStorage: StorageDriver = {
      put: async () => undefined,
      get: async () => null,
      delete: async () => {
        throw new Error("storage offline");
      },
    };
    const service = new ExportService(
      drizzle(pool, { schema }),
      failingStorage,
      new MemberDirectoryService(drizzle(pool, { schema })),
    );

    const error: unknown = await service.erase(alice.userId).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      code: "storage_unavailable",
    });

    // Nothing committed: the account is intact and the member can retry.
    expect(await count("sessions", "user_id", alice.userId)).toBe(1);
    expect(await count("photos", "user_id", alice.userId)).toBe(1);
    expect(await artifactExists(photo.storageKey)).toBe(true);
    const { rows } = await pool.query(`SELECT deleted_at FROM users WHERE id = $1`, [alice.userId]);
    expect(rows[0].deleted_at).toBeNull();
  });

  it("purges intake submissions past the retention ceiling (docs/retention.md)", async () => {
    await pool.query(
      `INSERT INTO intake_requests (email, locale, city, gender, status, created_at)
       VALUES ($1, 'nl', 'Gent', 'woman', 'pending', now() - ($2 || ' days')::interval)`,
      [`stale-${randomUUID()}@example.org`, INTAKE_RETENTION_DAYS + 5],
    );
    await pool.query(
      `INSERT INTO intake_requests (email, locale, city, gender, status, created_at)
       VALUES ($1, 'nl', 'Gent', 'woman', 'pending', now())`,
      [`fresh-${randomUUID()}@example.org`],
    );

    const housekeeping = app.get(HousekeepingService);
    await housekeeping.purgeStaleIntake();

    const { rows } = await pool.query(
      `SELECT email FROM intake_requests WHERE email LIKE 'stale-%'`,
    );
    expect(rows).toHaveLength(0);
    const { rows: freshRows } = await pool.query(
      `SELECT email FROM intake_requests WHERE email LIKE 'fresh-%'`,
    );
    expect(freshRows).toHaveLength(1);
  });
});
