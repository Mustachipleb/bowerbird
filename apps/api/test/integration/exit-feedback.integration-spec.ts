import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { MailService } from "../../src/auth/mail.service.js";
import { configureApp } from "../../src/configure-app.js";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * Exit feedback (product decision 2026-12-28): the optional "why are you
 * leaving?" step of account erasure. The contract this suite proves:
 *
 *   reasons are stored ANONYMOUSLY — the table has no member column to
 *   leak one, and the rows outlive the account, because they were never
 *   about a person; skipping stores nothing; an invalid reason is
 *   rejected; and feedback never blocks erasure.
 */
describe("Exit feedback (integration)", () => {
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

  const feedbackRows = async (): Promise<{ reason: string; day: string }[]> => {
    // to_char keeps the day a plain string — the raw pg driver would hand
    // back a Date (Drizzle's string mode does not apply to raw queries).
    const { rows } = await pool.query(
      `SELECT reason, to_char(day, 'YYYY-MM-DD') AS day FROM exit_feedback ORDER BY reason`,
    );
    return rows as { reason: string; day: string }[];
  };

  let cookie: string;

  beforeAll(async () => {
    // An established member first: magic links for unknown emails are never
    // sent (no account-existence leak), so there would be no mail to sign in with.
    await pool.query(`INSERT INTO users (email, locale) VALUES ($1, 'nl')`, ["exit-mira@example.org"]);
    cookie = await signIn("exit-mira@example.org");
  });

  it("stores the selected reasons anonymously — no member link exists to leak", async () => {
    const before = await feedbackRows();
    const res = await request(app.getHttpServer())
      .post("/api/exit-feedback")
      .set("Cookie", cookie)
      .send({ reasons: ["foundSomeone", "tooQuiet"] })
      .expect(204);
    expect(res.body).toEqual({});

    const after = await feedbackRows();
    expect(after.length).toBe(before.length + 2);
    const reasons = after.map((r) => r.reason);
    expect(reasons).toContain("foundSomeone");
    expect(reasons).toContain("tooQuiet");
    // The whole row is reason + day — the schema has no member column, so
    // anonymity is structural, not a convention.
    for (const row of after) {
      expect(Object.keys(row).sort()).toEqual(["day", "reason"]);
      expect(row.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("skipping stores nothing — the question is optional by construction", async () => {
    const before = await feedbackRows();
    await request(app.getHttpServer())
      .post("/api/exit-feedback")
      .set("Cookie", cookie)
      .send({ reasons: [] })
      .expect(204);
    expect((await feedbackRows()).length).toBe(before.length);
  });

  it("rejects a reason outside the closed set", async () => {
    await request(app.getHttpServer())
      .post("/api/exit-feedback")
      .set("Cookie", cookie)
      .send({ reasons: ["hateTheApp"] })
      .expect(400);
  });

  it("refuses the anonymous — the session is the gate, not the owner", async () => {
    await request(app.getHttpServer())
      .post("/api/exit-feedback")
      .send({ reasons: ["foundSomeone"] })
      .expect(401);
  });

  it("never blocks erasure — the anonymous rows outlive the account", async () => {
    const before = await feedbackRows();
    await request(app.getHttpServer())
      .post("/api/exit-feedback")
      .set("Cookie", cookie)
      .send({ reasons: ["notLookingAnymore"] })
      .expect(204);

    // The erasure moment: feedback first (if given), then erase. Both work.
    await request(app.getHttpServer()).delete("/api/me").set("Cookie", cookie).expect(204);

    const after = await feedbackRows();
    expect(after.length).toBe(before.length + 1);
    expect(after.map((r) => r.reason)).toContain("notLookingAnymore");
    // And the account is gone while the anonymous reason remains — the
    // departure informed the product without becoming data about a person.
    const session = await request(app.getHttpServer())
      .get("/api/auth/session")
      .set("Cookie", cookie)
      .expect(401);
    expect(session.body).toBeDefined();
  });
});