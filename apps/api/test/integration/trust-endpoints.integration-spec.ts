import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  blockRequestSchema,
  reportListSchema,
  reportSchema,
  type Report,
  type ReportList,
} from "@bowerbird/contracts";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * M5 trust API integration tests (TODO P3-2) — the member-facing
 * block/report endpoints over real HTTP against a real Postgres (full app
 * stack; JOBS_ENABLED=false is forced by test/setup-test-env.ts).
 *
 * Covers: block/unblock over HTTP (204, idempotent, self/unknown
 * rejections), audit entries for every safety action (append-only), the
 * report flow (notice-and-action — 201 with the member's own report view,
 * `pending` in the queue, own-list isolation between members), validation
 * (self-report 400, unknown target one generic 404) and the hard report
 * rate limit (6th filing within the hour → 429 `rate_limited`).
 *
 * Blocked-pair consequences (no match, no message, neutral close) are
 * covered in trust.integration-spec.ts (P3-1); this spec is the endpoint
 * surface + queue ingestion.
 */

interface Member {
  userId: string;
  cookie: string;
}

describe("Trust: block/report endpoints (integration)", () => {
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
    return { userId, cookie: `bb_session=${token}` };
  }

  const http = () => request(app.getHttpServer());
  const withSession = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    post: (url: string) => http().post(url).set("Cookie", cookie),
    delete: (url: string) => http().delete(url).set("Cookie", cookie),
  });

  let alice!: Member;
  let bob!: Member;
  let carol!: Member;

  beforeEach(async () => {
    // Fresh trio per test — the report rate limit (5/hour) is per member,
    // so quota-sensitive tests get their own members.
    alice = await member(`alice-${crypto.randomUUID()}@example.org`);
    bob = await member(`bob-${crypto.randomUUID()}@example.org`);
    carol = await member(`carol-${crypto.randomUUID()}@example.org`);
  });

  // --- blocks over HTTP ------------------------------------------------------

  it("blocks over HTTP: 204, idempotent, audit-logged; unblock removes it", async () => {
    const block = await withSession(alice.cookie)
      .post("/api/me/blocks")
      .send({ userId: bob.userId });
    expect(block.status).toBe(204);
    blockRequestSchema.parse({ userId: bob.userId }); // the wire shape round-trips

    // Idempotent: a second block is also 204 and writes no second row.
    await withSession(alice.cookie).post("/api/me/blocks").send({ userId: bob.userId }).expect(204);
    const { rows } = await pool.query(
      `SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2`,
      [alice.userId, bob.userId],
    );
    expect(rows).toHaveLength(1);

    // Audit: one block_created entry (append-only, no reason in payload).
    const audit = await pool.query(
      `SELECT action, payload FROM audit_log WHERE actor_user_id = $1 AND action = 'block_created'`,
      [alice.userId],
    );
    expect(audit.rows).toHaveLength(1);

    // Unblock: 204, row gone, one block_removed entry.
    await withSession(alice.cookie).delete(`/api/me/blocks/${bob.userId}`).expect(204);
    const after = await pool.query(
      `SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2`,
      [alice.userId, bob.userId],
    );
    expect(after.rows).toHaveLength(0);
    const removed = await pool.query(
      `SELECT 1 FROM audit_log WHERE actor_user_id = $1 AND action = 'block_removed'`,
      [alice.userId],
    );
    expect(removed.rows).toHaveLength(1);

    // Unblocking a stranger is a no-op 204 — and writes NO audit entry.
    await withSession(alice.cookie).delete(`/api/me/blocks/${carol.userId}`).expect(204);
    const removedAgain = await pool.query(
      `SELECT 1 FROM audit_log WHERE actor_user_id = $1 AND action = 'block_removed'`,
      [alice.userId],
    );
    expect(removedAgain.rows).toHaveLength(1);
  });

  it("rejects self-block (400) and unknown targets (one generic 404)", async () => {
    const self = await withSession(alice.cookie)
      .post("/api/me/blocks")
      .send({ userId: alice.userId });
    expect(self.status).toBe(400);
    expect(self.body.code).toBe("validation_failed");

    const unknown = await withSession(alice.cookie)
      .post("/api/me/blocks")
      .send({ userId: "9f8e7d6c-5b4a-3210-9876-543210fedcba" });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe("not_found");

    // Unauthenticated: the endpoints stay behind the session guard.
    await http().post("/api/me/blocks").send({ userId: bob.userId }).expect(401);
  });

  // --- reports over HTTP --------------------------------------------------------

  it("files a report (notice-and-action): 201, pending in the queue, audit-logged", async () => {
    const res = await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({
        targetType: "user",
        targetUserId: bob.userId,
        category: "harassment",
        details: "Repeated unwanted messages.",
      })
      .expect(201);

    // The response is the member's own report view — status pending, no
    // reporter/target identity, no counts (the contract strips them).
    const report = reportSchema.parse(res.body) as Report;
    expect(report.status).toBe("pending");
    expect(report.appealStatus).toBe("none");
    expect(report.statementOfReason).toBeNull();
    expect("reporterUserId" in (res.body as object)).toBe(false);
    expect("targetUserId" in (res.body as object)).toBe(false);

    // It entered the admin queue (status pending — P3-3 reads this queue).
    const { rows } = await pool.query(
      `SELECT reporter_id, target_user_id, category, status, details FROM reports WHERE id = $1`,
      [report.id],
    );
    expect(rows[0]).toMatchObject({
      reporter_id: alice.userId,
      target_user_id: bob.userId,
      category: "harassment",
      status: "pending",
      details: "Repeated unwanted messages.",
    });

    // Audit entry: the filing is recorded (details stay in the report row).
    const audit = await pool.query(
      `SELECT action, target_id, payload FROM audit_log WHERE actor_user_id = $1 AND action = 'report_filed'`,
      [alice.userId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].target_id).toBe(bob.userId);
  });

  it("a member sees only their OWN reports — the list is strictly self-scoped", async () => {
    await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: bob.userId, category: "spam_or_scam" })
      .expect(201);
    await withSession(bob.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: alice.userId, category: "other" })
      .expect(201);

    const aliceRes = await withSession(alice.cookie).get("/api/me/reports").expect(200);
    const aliceList = reportListSchema.parse(aliceRes.body) as ReportList;
    expect(aliceList.reports).toHaveLength(1);
    expect(aliceList.reports[0]?.category).toBe("spam_or_scam");

    const bobRes = await withSession(bob.cookie).get("/api/me/reports").expect(200);
    const bobList = reportListSchema.parse(bobRes.body) as ReportList;
    expect(bobList.reports).toHaveLength(1);
    expect(bobList.reports[0]?.category).toBe("other");

    // Unauthenticated: 401.
    await http().get("/api/me/reports").expect(401);
  });

  it("validates the report: self-report 400, unknown target one generic 404, bad category rejected", async () => {
    const self = await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: alice.userId, category: "other" });
    expect(self.status).toBe(400);
    expect(self.body.code).toBe("validation_failed");

    const unknown = await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({
        targetType: "user",
        targetUserId: "9f8e7d6c-5b4a-3210-9876-543210fedcba",
        category: "other",
      });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe("not_found");

    const badCategory = await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: bob.userId, category: "vibes" });
    expect(badCategory.status).toBe(400);
  });

  it("rate-limits reports hard: 5/hour per member, then 429 rate_limited", async () => {
    for (let i = 0; i < 5; i++) {
      await withSession(alice.cookie)
        .post("/api/me/reports")
        .send({ targetType: "user", targetUserId: bob.userId, category: "other" })
        .expect(201);
    }
    const sixth = await withSession(alice.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: bob.userId, category: "other" });
    expect(sixth.status).toBe(429);
    expect(sixth.body.code).toBe("rate_limited");

    // The limit is per member — bob still files fine.
    await withSession(bob.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: alice.userId, category: "other" })
      .expect(201);
  });
});
