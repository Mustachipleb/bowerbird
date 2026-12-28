import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { MailService } from "../../src/auth/mail.service.js";
import { configureApp } from "../../src/configure-app.js";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): a member-chosen
 * pause on daily introductions. The contract this suite proves:
 *
 *   start → the state says so, today's set goes calm, and the resting
 *   member drops out of everyone's candidate pool (symmetric silence);
 *   resume → back to normal, marker cleared;
 *   an expired marker reads as not resting; the GDPR export carries the
 *   marker (and nothing else about the rest — no counters, no history).
 */
describe("Resting mode (integration)", () => {
  let app: INestApplication;
  let pool: Pool;
  let mail: MailService;

  beforeAll(async () => {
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
    opts: { restingUntil?: Date | null } = {},
  ): Promise<string> {
    const { rows } = await pool.query(
      `INSERT INTO users (email, locale, resting_until) VALUES ($1, 'nl', $2) RETURNING id`,
      [email, opts.restingUntil ?? null],
    );
    return rows[0].id as string;
  }

  /** Magic-link sign-in for an established member; returns the session cookie. */
  async function signIn(email: string): Promise<string> {
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email, locale: "nl" })
      .expect(202);
    const url = mail.latestMagicLinkUrl();
    if (url === null) throw new Error("no email captured");
    const token = url.split("/api/auth/magic-link/")[1] as string;
    const res = await request(app.getHttpServer())
      .post(`/api/auth/magic-link/${token}`)
      .expect(302);
    const setCookies = res.headers["set-cookie"] as string[] | undefined;
    const cookie = setCookies?.find((c) => c.startsWith("bb_session="))?.split(";")[0];
    if (cookie === undefined) throw new Error("sign-in set no session cookie");
    return cookie;
  }

  let anoukCookie: string;
  let bramCookie: string;

  beforeAll(async () => {
    await insertUser("rest-anouk@example.org");
    await insertUser("rest-bram@example.org");
    anoukCookie = await signIn("rest-anouk@example.org");
    bramCookie = await signIn("rest-bram@example.org");
  });

  // --- the pause ---------------------------------------------------------------

  it("starts a rest: the state says so and today's set goes calm", async () => {
    const res = await request(app.getHttpServer())
      .put("/api/me/resting")
      .set("Cookie", anoukCookie)
      .send({ action: "rest", duration: "1w" })
      .expect(200);
    expect(res.body.resting).toBe(true);
    expect(res.body.restingUntil).not.toBeNull();
    // ~7 days out, and no date-shaped metric beyond the single marker.
    const until = new Date(res.body.restingUntil as string).getTime();
    expect(until - Date.now()).toBeGreaterThan(6 * 86_400_000);
    expect(until - Date.now()).toBeLessThanOrEqual(7 * 86_400_000);

    const today = await request(app.getHttpServer())
      .get("/api/me/introductions/today")
      .set("Cookie", anoukCookie)
      .expect(200);
    expect(today.body.resting).toBe(true);
    expect(today.body.introductions).toEqual([]);
  });

  it("drops the resting member from everyone's candidate pool", async () => {
    // Bram is not resting: with Anouk resting the only other member, his
    // today set must stay empty — a resting member is never introduced,
    // in either direction.
    const bram = await request(app.getHttpServer())
      .get("/api/me/introductions/today")
      .set("Cookie", bramCookie)
      .expect(200);
    expect(bram.body.resting).toBe(false);
    expect(bram.body.introductions).toEqual([]);
  });

  it("carries the marker in the GDPR export — and nothing else about the rest", async () => {
    const exportRes = await request(app.getHttpServer())
      .get("/api/me/export")
      .set("Cookie", anoukCookie)
      .expect(200);
    expect(exportRes.body.account.restingUntil).not.toBeNull();
    // No resting counters, no rest history anywhere in the export.
    const keys = Object.keys(exportRes.body.account);
    expect(keys).not.toContain("restCount");
    expect(keys).not.toContain("restingHistory");
  });

  it("resumes: marker cleared, introductions normal again", async () => {
    const res = await request(app.getHttpServer())
      .put("/api/me/resting")
      .set("Cookie", anoukCookie)
      .send({ action: "resume" })
      .expect(200);
    expect(res.body).toEqual({ resting: false, restingUntil: null });

    const today = await request(app.getHttpServer())
      .get("/api/me/introductions/today")
      .set("Cookie", anoukCookie)
      .expect(200);
    expect(today.body.resting).toBe(false);
    // Back in the pool: the generator schedules her again (Bram is the only
    // other active member, and she shares his language).
    expect(today.body.introductions.length).toBeGreaterThanOrEqual(1);
  });

  // --- edge cases ---------------------------------------------------------------

  it("an expired marker reads as not resting (no stale date on the wire)", async () => {
    await insertUser("rest-expired@example.org", {
      restingUntil: new Date(Date.now() - 86_400_000),
    });
    const cookie = await signIn("rest-expired@example.org");
    const state = await request(app.getHttpServer())
      .get("/api/me/resting")
      .set("Cookie", cookie)
      .expect(200);
    expect(state.body).toEqual({ resting: false, restingUntil: null });
  });

  it("rejects a duration outside the fixed enum", async () => {
    await request(app.getHttpServer())
      .put("/api/me/resting")
      .set("Cookie", anoukCookie)
      .send({ action: "rest", duration: "2d" })
      .expect(400);
  });

  it("resting never blocks sign-in or the member's own data", async () => {
    // The expired-marker member above signed in fine while their marker
    // existed; an active rest must behave the same (a pause is not a
    // suspension). Resume first so the suite ends clean.
    await request(app.getHttpServer())
      .put("/api/me/resting")
      .set("Cookie", anoukCookie)
      .send({ action: "rest", duration: "1m" })
      .expect(200);
    const session = await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", anoukCookie)
      .expect(200);
    expect(session.body.email).toBe("rest-anouk@example.org");
    await request(app.getHttpServer())
      .put("/api/me/resting")
      .set("Cookie", anoukCookie)
      .send({ action: "resume" })
      .expect(200);
  });
});