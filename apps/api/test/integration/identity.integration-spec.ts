import { createHash } from "node:crypto";

import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { MailService } from "../../src/auth/mail.service.js";
import { configureApp } from "../../src/configure-app.js";
import { prepareDatabase, testPool } from "../helpers/db.js";
import {
  buildAuthenticationAssertion,
  buildRegistrationCredential,
} from "../helpers/webauthn-mock.js";

/**
 * M1 identity integration tests — full HTTP flows against a real Postgres
 * (compose.dev.yml locally, a service container in CI):
 *
 *   invite → redeem → magic link → account creation → session → invites
 *   budget → intake form → origin check → passkey register/login → logout.
 *
 * The mail transport is MAIL_MODE=memory, so magic-link URLs are read from
 * the captured messages — the same URLs a user would click in an email.
 */

const WEB_APP_URL = "http://localhost:5173";

describe("Identity flows (integration)", () => {
  let app: INestApplication;
  let pool: Pool;
  let mail: MailService;

  beforeAll(async () => {
    // Env (MAIL_MODE=memory, WEB_APP_URL) is fixed by test/setup-test-env.ts
    // before this file's imports — ConfigModule validates at import time.
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    mail = app.get(MailService);
    pool = testPool();
  });

  afterAll(async () => {
    await pool?.end();
    await app?.close();
  });

  // --- fixtures & helpers ----------------------------------------------------

  async function insertUser(
    email: string,
    opts: {
      locale?: string;
      role?: string;
      createdAt?: Date;
      paused?: boolean;
      deletedAt?: Date;
    } = {},
  ): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (email, locale, role, invite_paused, created_at, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        email,
        opts.locale ?? "nl",
        opts.role ?? "member",
        opts.paused ?? false,
        opts.createdAt ?? new Date(),
        opts.deletedAt ?? null,
      ],
    );
    return rows[0].id as string;
  }

  async function insertInvite(
    code: string,
    createdById: string | null,
    expiresAt: Date = new Date(Date.now() + 30 * 86_400_000),
  ): Promise<void> {
    await pool.query(`INSERT INTO invites (code, created_by_id, expires_at) VALUES ($1, $2, $3)`, [
      code,
      createdById,
      expiresAt,
    ]);
  }

  /** The magic-link token from the newest captured email. */
  function latestToken(): string {
    const url = mail.latestMagicLinkUrl();
    if (url === null) throw new Error("no email captured");
    return url.split("/api/auth/magic-link/")[1] as string;
  }

  /** The session cookie of a response that set one (throws otherwise). */
  function sessionCookie(res: request.Response): string {
    const cookie = findSessionCookie(res);
    if (cookie === null) throw new Error("response set no session cookie");
    return cookie;
  }

  /** True when the response carries a session cookie (negative assertions). */
  function hasSessionCookie(res: request.Response): boolean {
    return findSessionCookie(res) !== null;
  }

  function findSessionCookie(res: request.Response): string | null {
    const setCookies = res.headers["set-cookie"] as string[] | undefined;
    const cookie = setCookies?.find((c) => c.startsWith("bb_session="));
    return cookie?.split(";")[0] ?? null;
  }

  const capturedCount = () => mail.getCaptured().length;

  // --- 1. health ---------------------------------------------------------------

  it("GET /api/health reports ok with the database up", async () => {
    const res = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(res.body).toEqual({ status: "ok", database: "ok" });
  });

  // --- 2. inviter: magic-link login + invite creation --------------------------

  let inviterId: string;
  let inviterCookie: string;
  let inviteCode: string;

  it("signs an established member in via magic link (login kind)", async () => {
    inviterId = await insertUser("inviter@example.org", {
      createdAt: new Date(Date.now() - 92 * 86_400_000), // ~3 months
    });
    const before = capturedCount();
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email: "inviter@example.org", locale: "nl" })
      .expect(202);
    expect(capturedCount()).toBe(before + 1);

    // Consumption happens on POST — the GET landing page only confirms
    // (audit P0-9: scanners replay GETs and must not consume tokens).
    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    expect(res.headers.location).toBe(`${WEB_APP_URL}/nl`);
    inviterCookie = sessionCookie(res);
    expect(inviterCookie).toMatch(/^bb_session=/);
  });

  it("GET /api/auth/session returns the session user (contract shape)", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(res.body).toEqual({
      id: inviterId,
      email: "inviter@example.org",
      locale: "nl",
      role: "member",
      passkeyCount: 0,
    });
  });

  it("POST /api/invites creates an invite from the banked budget", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/invites")
      .set("Cookie", inviterCookie as string)
      .expect(201);
    expect(res.body.code).toMatch(/^[0-9A-Z]{16}$/);
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    inviteCode = res.body.code;

    const balance = await request(app.getHttpServer())
      .get("/api/invites/balance")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    // Account is ~3 months old: 3 monthly accruals of 2, banked balance
    // capped at 5, minus the 1 invite just issued = 4.
    expect(balance.body).toEqual({
      available: 4,
      cap: 5,
      perMonth: 2,
      issued: 1,
      paused: false,
    });
  });

  // --- 3. redeem → account creation --------------------------------------------

  it("redeems an invite and creates the account at magic-link consumption", async () => {
    const before = capturedCount();
    await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({
        code: inviteCode,
        email: "newperson@example.org",
        locale: "fr",
        ageConfirmed: true,
      })
      .expect(202);
    expect(capturedCount()).toBe(before + 1);

    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    // Redirect lands in the redeemed locale (the invitee chose fr).
    expect(res.headers.location).toBe(`${WEB_APP_URL}/fr`);
    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/^bb_session=/);

    const session = await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", cookie as string)
      .expect(200);
    expect(session.body).toMatchObject({
      email: "newperson@example.org",
      locale: "fr",
      role: "member",
    });

    // Vouching record: the invite is bound to the new member (spec §3.1).
    const invite = await pool.query(
      `SELECT redeemed_at, redeemed_by_id FROM invites WHERE code = $1`,
      [inviteCode],
    );
    expect(invite.rows[0].redeemed_at).toBeInstanceOf(Date);
    expect(invite.rows[0].redeemed_by_id).toBe(session.body.id);
  });

  it("refuses to redeem the same code twice, and unknown codes alike", async () => {
    const used = await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({
        code: inviteCode,
        email: "someone.else@example.org",
        locale: "nl",
        ageConfirmed: true,
      })
      .expect(404);
    expect(used.body.code).toBe("invite_invalid");

    const unknown = await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({
        code: "0000000000000000",
        email: "someone.else@example.org",
        locale: "nl",
        ageConfirmed: true,
      })
      .expect(404);
    expect(unknown.body.code).toBe("invite_invalid");
  });

  it("refuses redemption without the 18+ attestation", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({ code: inviteCode, email: "x@example.org", locale: "nl" })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
    expect(res.body.fields.ageConfirmed).toBeDefined();
  });

  // --- 4. magic-link hygiene -----------------------------------------------------

  it("a consumed magic link cannot be consumed again", async () => {
    // Re-use the token from the successful redemption above.
    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    expect(res.headers.location).toBe(`${WEB_APP_URL}/nl/magic-link-error`);
    expect(hasSessionCookie(res)).toBe(false);
  });

  it("GET on a valid link shows a confirm page and consumes nothing", async () => {
    // Audit P0-9: the emailed GET is scanner-safe — a prefetcher replaying
    // it gets a confirmation page, never a consumed token or a session.
    const before = capturedCount();
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email: "inviter@example.org", locale: "nl" })
      .expect(202);
    expect(capturedCount()).toBe(before + 1);
    const token = latestToken();

    const landing = await request(app.getHttpServer())
      .get(`/api/auth/magic-link/${token}`)
      .expect(200);
    expect(landing.headers["content-type"]).toContain("text/html");
    expect(landing.text).toContain('<form method="post">');
    expect(landing.text).toContain("Log in bij Bowerbird");
    expect(hasSessionCookie(landing)).toBe(false);
    // The serif display face is self-hosted on this origin — guaranteed
    // even where the machine has no serif fonts (design.md §3.7).
    expect(landing.text).toContain("font-src 'self'");
    expect(landing.text).toContain("/fonts/newsreader-latin-wght-normal.woff2");

    // The same token still consumes via POST — the confirmation form.
    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${token}`)
      .expect(302);
    expect(res.headers.location).toBe(`${WEB_APP_URL}/nl`);
    expect(hasSessionCookie(res)).toBe(true);
  });

  it("serves the self-hosted Newsreader subsets as cacheable static files", async () => {
    // /fonts is mounted before the private/no-store middleware: the font
    // bytes are public, static and user-independent, so a shared cache may
    // keep them (everything else on this service stays no-store).
    const res = await request(app.getHttpServer())
      .get("/fonts/newsreader-latin-wght-normal.woff2")
      .expect(200);
    expect(res.headers["content-type"]).toContain("woff2");
    expect(res.headers["cache-control"]).toContain("public");
    // woff2 magic bytes — real font data, not an error page.
    expect(Buffer.from(res.body).subarray(0, 4).toString("ascii")).toBe("wOF2");
  });

  it("an erased member's email cannot re-register via magic link (no 500)", async () => {
    // GDPR erasure keeps the row — and its unique email key — with deleted_at
    // (audit P0-9). M5's erasure workflow decides revive-vs-new; until then
    // re-registration fails cleanly, never with a unique-constraint 500.
    const erasedId = await insertUser("erased@example.org", {
      deletedAt: new Date(Date.now() - 86_400_000),
    });
    await insertInvite("0000000000000002", inviterId);
    await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({
        code: "0000000000000002",
        email: "erased@example.org",
        locale: "nl",
        ageConfirmed: true,
      })
      .expect(202);

    // The GET landing page fails the same quiet way — no confirm page for an
    // unusable address, no state probing.
    const landing = await request(app.getHttpServer())
      .get(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    expect(landing.headers.location).toBe(`${WEB_APP_URL}/nl/magic-link-error`);

    // Nor does the POST that consumes it.
    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    expect(res.headers.location).toBe(`${WEB_APP_URL}/nl/magic-link-error`);
    expect(hasSessionCookie(res)).toBe(false);

    // No second account, and the erased row is untouched.
    const users = await pool.query(`SELECT id, deleted_at FROM users WHERE email = $1`, [
      "erased@example.org",
    ]);
    expect(users.rowCount).toBe(1);
    expect(users.rows[0].id).toBe(erasedId);
    expect(users.rows[0].deleted_at).not.toBeNull();
  });

  it("an expired magic link fails the same quiet way", async () => {
    const tokenHash = createHash("sha256").update("expired-token", "utf8").digest("hex");
    await pool.query(
      `INSERT INTO magic_links (token_hash, purpose, email, locale, expires_at, used_at)
       VALUES ($1, 'login', 'inviter@example.org', 'nl', now() - interval '1 hour', NULL)`,
      [tokenHash],
    );
    // The GET landing validates without consuming — an expired token is
    // refused there just as it is on the consuming POST.
    const res = await request(app.getHttpServer())
      .get("/api/auth/magic-link/expired-token")
      .expect(302);
    expect(res.headers.location).toBe(`${WEB_APP_URL}/nl/magic-link-error`);
    expect(hasSessionCookie(res)).toBe(false);
  });

  it("an expired invite code is refused", async () => {
    // 16 chars from the code alphabet (no I/L/O/U) — valid format, expired date.
    await insertInvite("0000000000000001", inviterId, new Date(Date.now() - 86_400_000));
    const res = await request(app.getHttpServer())
      .post("/api/invites/redeem")
      .send({
        code: "0000000000000001",
        email: "late@example.org",
        locale: "nl",
        ageConfirmed: true,
      })
      .expect(404);
    expect(res.body.code).toBe("invite_invalid");
  });

  it("a login magic link for an unknown email is silent (no enumeration)", async () => {
    const before = capturedCount();
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email: "ghost@example.org" })
      .expect(202);
    expect(capturedCount()).toBe(before); // nothing sent, same 202
  });

  // --- 5. intake -----------------------------------------------------------------

  it("accepts an intake submission and stores it for review (no queue position)", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/intake")
      .send({
        email: "interested@example.org",
        locale: "nl",
        city: "Gent",
        gender: "woman",
        ageConfirmed: true,
      })
      .expect(202);
    expect(res.body).toEqual({ accepted: true });
    expect(Object.keys(res.body)).toEqual(["accepted"]);

    const stored = await pool.query(
      `SELECT email, locale, city, gender, status FROM intake_requests WHERE email = $1`,
      ["interested@example.org"],
    );
    expect(stored.rows).toEqual([
      {
        email: "interested@example.org",
        locale: "nl",
        city: "Gent",
        gender: "woman",
        status: "pending",
      },
    ]);
  });

  it("rejects incomplete intake submissions with field details", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/intake")
      .send({ email: "not-an-email", locale: "de", city: "X" })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
    expect(Object.keys(res.body.fields).sort()).toEqual([
      "ageConfirmed",
      "city",
      "email",
      "gender",
      "locale",
    ]);
  });

  // --- 6. CSRF origin check --------------------------------------------------------

  it("rejects state-changing requests from a foreign origin", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/intake")
      .set("Origin", "https://evil.example.org")
      .send({
        email: "x@example.org",
        locale: "nl",
        city: "Leuven",
        gender: "man",
        ageConfirmed: true,
      })
      .expect(403);
    expect(res.body.code).toBe("origin_rejected");
  });

  it("accepts state-changing requests from the configured app origin", async () => {
    await request(app.getHttpServer())
      .post("/api/intake")
      .set("Origin", WEB_APP_URL)
      .send({
        email: "same-origin@example.org",
        locale: "nl",
        city: "Leuven",
        gender: "man",
        ageConfirmed: true,
      })
      .expect(202);
  });

  // --- 7. passkeys (synthetic credentials, fully library-verified) -----------------

  it("registers a passkey for the signed-in member", async () => {
    const options = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(options.body.challengeId).toBeTruthy();
    expect(options.body.options.challenge).toBeTruthy();
    expect(options.body.options.rp.id).toBe("localhost");

    const credential = buildRegistrationCredential({
      challenge: options.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: options.body.options.rp.id as string,
    });

    await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/verify")
      .set("Cookie", inviterCookie as string)
      .send({ challengeId: options.body.challengeId, credential: credential.payload })
      .expect(204);

    const list = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(list.body.passkeys).toHaveLength(1);
    expect(list.body.passkeys[0]).toMatchObject({ id: expect.any(String) });

    const session = await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(session.body.passkeyCount).toBe(1);
  });

  it("signs in with the passkey (assertion verified, session issued)", async () => {
    // Register a fresh credential whose private key we keep for the assertion.
    const regOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    const credential = buildRegistrationCredential({
      challenge: regOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: regOptions.body.options.rp.id as string,
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/verify")
      .set("Cookie", inviterCookie as string)
      .send({ challengeId: regOptions.body.challengeId, credential: credential.payload })
      .expect(204);

    const loginOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/options")
      .send({ email: "inviter@example.org" })
      .expect(200);
    // Two credentials registered so far; the allow-list must cover them.
    expect(loginOptions.body.options.allowCredentials.length).toBeGreaterThanOrEqual(1);

    const assertion = buildAuthenticationAssertion({
      challenge: loginOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
      credentialId: credential.credentialId,
      privateKey: credential.privateKey,
    });

    const res = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/verify")
      .send({
        email: "inviter@example.org",
        challengeId: loginOptions.body.challengeId,
        credential: assertion,
      })
      .expect(200);
    expect(res.body).toMatchObject({ email: "inviter@example.org", role: "member" });
    expect(sessionCookie(res)).toMatch(/^bb_session=/);
  });

  it("accepts an assertion without user verification (login options say 'preferred')", async () => {
    // A security key without UV/biometrics must still sign in: the options
    // we hand the browser say userVerification: "preferred", so the server
    // must not require the UV flag.
    const regOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    const credential = buildRegistrationCredential({
      challenge: regOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: regOptions.body.options.rp.id as string,
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/verify")
      .set("Cookie", inviterCookie as string)
      .send({ challengeId: regOptions.body.challengeId, credential: credential.payload })
      .expect(204);

    const loginOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/options")
      .send({ email: "inviter@example.org" })
      .expect(200);

    const assertion = buildAuthenticationAssertion({
      challenge: loginOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
      credentialId: credential.credentialId,
      privateKey: credential.privateKey,
      userVerified: false,
    });

    const res = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/verify")
      .send({
        email: "inviter@example.org",
        challengeId: loginOptions.body.challengeId,
        credential: assertion,
      })
      .expect(200);
    expect(res.body).toMatchObject({ email: "inviter@example.org", role: "member" });
    expect(sessionCookie(res)).toMatch(/^bb_session=/);
  });

  it("fails passkey login generically for unknown emails (no enumeration)", async () => {
    const options = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/options")
      .send({ email: "ghost@example.org" })
      .expect(200);
    // Empty allow-list: nothing revealed about whether the account exists.
    expect(options.body.options.allowCredentials).toEqual([]);

    const credential = buildRegistrationCredential({
      challenge: options.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
    });
    const assertion = buildAuthenticationAssertion({
      challenge: options.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
      credentialId: credential.credentialId,
      privateKey: credential.privateKey,
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/verify")
      .send({
        email: "ghost@example.org",
        challengeId: options.body.challengeId,
        credential: assertion,
      })
      .expect(401);
  });

  it("refuses replayed passkey challenges", async () => {
    const options = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/options")
      .send({ email: "inviter@example.org" })
      .expect(200);
    const challengeId = options.body.challengeId as string;

    // First use consumes the challenge...
    const regOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    const credential = buildRegistrationCredential({
      challenge: regOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
    });
    const assertion = buildAuthenticationAssertion({
      challenge: options.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
      credentialId: credential.credentialId,
      privateKey: credential.privateKey,
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/verify")
      .send({
        email: "inviter@example.org",
        challengeId,
        credential: assertion,
      })
      // The credential was never registered for this user, so verification
      // fails — but the challenge itself is gone either way.
      .expect((res) => {
        expect([400, 401]).toContain(res.status);
      });

    // Replay: the stored challenge no longer exists.
    const replay = await request(app.getHttpServer())
      .post("/api/auth/passkeys/login/verify")
      .send({
        email: "inviter@example.org",
        challengeId,
        credential: assertion,
      })
      .expect(400);
    expect(replay.body.code).toBe("passkey_challenge_invalid");
  });

  it("deletes one of the member's own passkeys", async () => {
    // The list exposes the credential's row id; diff before/after a
    // registration to find the new one, then delete it.
    const beforeList = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", inviterCookie as string)
      .expect(200);

    const regOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    const credential = buildRegistrationCredential({
      challenge: regOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/verify")
      .set("Cookie", inviterCookie as string)
      .send({ challengeId: regOptions.body.challengeId, credential: credential.payload })
      .expect(204);

    const afterList = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(afterList.body.passkeys).toHaveLength(beforeList.body.passkeys.length + 1);
    const added = afterList.body.passkeys.find(
      (p: { id: string }) => !beforeList.body.passkeys.some((b: { id: string }) => b.id === p.id),
    ) as { id: string } | undefined;
    if (added === undefined) {
      throw new Error("registered credential not found in the list");
    }

    await request(app.getHttpServer())
      .delete(`/api/auth/passkeys/${added.id}`)
      .set("Cookie", inviterCookie as string)
      .expect(204);

    const finalList = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", inviterCookie as string)
      .expect(200);
    expect(finalList.body.passkeys).toHaveLength(beforeList.body.passkeys.length);
    expect(finalList.body.passkeys.map((p: { id: string }) => p.id)).not.toContain(added.id);

    // Deleting it again — or a malformed id — is one honest 404, never a 500.
    await request(app.getHttpServer())
      .delete(`/api/auth/passkeys/${added.id}`)
      .set("Cookie", inviterCookie as string)
      .expect(404);
    await request(app.getHttpServer())
      .delete("/api/auth/passkeys/not-a-uuid")
      .set("Cookie", inviterCookie as string)
      .expect(404);
  });

  it("cannot delete another member's passkey (ownership is enforced)", async () => {
    // A second member signs in and registers their own credential.
    await insertUser("othermember@example.org");
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email: "othermember@example.org", locale: "nl" })
      .expect(202);
    const signIn = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${latestToken()}`)
      .expect(302);
    const otherCookie = sessionCookie(signIn);

    const regOptions = await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/options")
      .set("Cookie", otherCookie as string)
      .expect(200);
    const credential = buildRegistrationCredential({
      challenge: regOptions.body.options.challenge as string,
      origin: WEB_APP_URL,
      rpId: "localhost",
    });
    await request(app.getHttpServer())
      .post("/api/auth/passkeys/register/verify")
      .set("Cookie", otherCookie as string)
      .send({ challengeId: regOptions.body.challengeId, credential: credential.payload })
      .expect(204);

    const ownerList = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", otherCookie as string)
      .expect(200);
    const theirCredential = ownerList.body.passkeys[0] as { id: string };

    // The inviter tries to delete it: 404, and it survives for its owner…
    await request(app.getHttpServer())
      .delete(`/api/auth/passkeys/${theirCredential.id}`)
      .set("Cookie", inviterCookie as string)
      .expect(404);
    const stillThere = await request(app.getHttpServer())
      .get("/api/auth/passkeys")
      .set("Cookie", otherCookie as string)
      .expect(200);
    expect(stillThere.body.passkeys.map((p: { id: string }) => p.id)).toContain(theirCredential.id);

    // …and unauthenticated deletes never work.
    await request(app.getHttpServer())
      .delete(`/api/auth/passkeys/${theirCredential.id}`)
      .expect(401);

    // The owner can delete their own.
    await request(app.getHttpServer())
      .delete(`/api/auth/passkeys/${theirCredential.id}`)
      .set("Cookie", otherCookie as string)
      .expect(204);
  });

  // --- 8. logout --------------------------------------------------------------------

  it("logout destroys the session", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Cookie", inviterCookie as string)
      .expect(204);
    await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", inviterCookie as string)
      .expect(401);
  });

  it("unauthenticated session access is a clean 401", async () => {
    const res = await request(app.getHttpServer()).get("/api/auth/session").expect(401);
    expect(res.body.code).toBe("unauthorized");
  });
});
