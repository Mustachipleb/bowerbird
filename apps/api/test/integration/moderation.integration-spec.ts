import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  appealListSchema,
  appealSchema,
  moderationNoticeListSchema,
  moderationReportListSchema,
  reportSchema,
  transparencyMetricsSchema,
  type Appeal,
  type AppealList,
  type ModerationNoticeList,
  type ModerationReport,
  type ModerationReportList,
  type Report,
  type TransparencyMetrics,
} from "@bowerbird/contracts";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * M5 moderation integration tests (TODO P3-3) — the admin queue, the
 * actions, the appeal/complaint flow and the transparency endpoint over
 * real HTTP against a real Postgres (full app stack; JOBS_ENABLED=false is
 * forced by test/setup-test-env.ts).
 *
 * Covers: authorization (member → 403, anonymous → 401), the queue view
 * (the only shape with both member ids — internal), every action
 * (dismiss/warning/suspension/ban/pause/resume invites) with its audit
 * entry and its member-facing consequence (statement of reason shown to
 * the affected member via moderation-notices; suspension/ban set the
 * marker AND revoke sessions), statement-of-reason enforcement (member-
 * affecting actions without one → 400), one-action-per-report (409), the
 * appeal flow end to end (file → queue → resolve → member sees outcome +
 * statement, report appealStatus synced, re-appeal refused, foreign
 * report 404), complaints (Art. 20, no report), and the public aggregate
 * transparency endpoint (no per-member data can ride through).
 *
 * Every test creates its own members (the report rate limit is per
 * session), so the suite has no cross-test state beyond the DB itself.
 */

interface Member {
  userId: string;
  cookie: string;
  role: string;
}

describe("Moderation: admin queue, actions, appeals, transparency (integration)", () => {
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

  /** A user (+ session) with the given role; returns the cookie header value. */
  async function member(email: string, role = "member"): Promise<Member> {
    const { rows } = await pool.query(
      `INSERT INTO users (email, role) VALUES ($1, $2) RETURNING id, role`,
      [email, role],
    );
    const userId = rows[0].id as string;
    const token = newSessionToken();
    await pool.query(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [
      userId,
      hashToken(token),
      new Date(Date.now() + 86_400_000),
    ]);
    return { userId, cookie: `bb_session=${token}`, role: rows[0].role as string };
  }

  const fresh = () => `${Math.random().toString(36).slice(2)}@example.org`;

  const http = () => request(app.getHttpServer());
  const withSession = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    post: (url: string) => http().post(url).set("Cookie", cookie),
  });

  /** File a report as `reporter` against `target` (rate limit: one per test). */
  async function report(
    reporter: Member,
    target: Member,
    category = "harassment",
  ): Promise<string> {
    const res = await withSession(reporter.cookie)
      .post("/api/me/reports")
      .send({ targetType: "user", targetUserId: target.userId, category })
      .expect(201);
    return (reportSchema.parse(res.body) as Report).id;
  }

  it("guards the admin surface: member → 403, anonymous → 401", async () => {
    const admin = await member(fresh(), "admin");
    const normal = await member(fresh());

    await withSession(admin.cookie).get("/api/admin/reports").expect(200);
    const forbidden = await withSession(normal.cookie).get("/api/admin/reports");
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe("forbidden");
    await http().get("/api/admin/reports").expect(401);
    await http().get("/api/admin/appeals").expect(401);
  });

  it("queues reports and takes a warning: statement required, audit + member notice", async () => {
    const admin = await member(fresh(), "admin");
    const alice = await member(fresh());
    const bob = await member(fresh());
    const reportId = await report(alice, bob);

    // The queue is the internal view: both member ids, the details.
    const queue = await withSession(admin.cookie).get("/api/admin/reports").expect(200);
    const list = moderationReportListSchema.parse(queue.body) as ModerationReportList;
    const queued = list.reports.find((entry) => entry.id === reportId);
    expect(queued).toBeDefined();
    expect(queued?.reporterUserId).toBe(alice.userId);
    expect(queued?.targetUserId).toBe(bob.userId);
    expect(queued?.status).toBe("pending");

    // Warning without a statement: refused (DSA Art. 17).
    const noStatement = await withSession(admin.cookie)
      .post(`/api/admin/reports/${reportId}/action`)
      .send({ action: "warning" });
    expect(noStatement.status).toBe(400);
    expect(noStatement.body.code).toBe("validation_failed");

    // Warning with a statement: resolved, statement stored.
    const acted = await withSession(admin.cookie)
      .post(`/api/admin/reports/${reportId}/action`)
      .send({ action: "warning", statementOfReason: "We warned the member about their messages." })
      .expect(200);
    const warning = moderationReportListSchema.parse({ reports: [acted.body] })
      .reports[0] as ModerationReport;
    expect(warning.status).toBe("resolved");
    expect(warning.resolution).toBe("warning");
    expect(warning.statementOfReason).toBe("We warned the member about their messages.");

    // The affected member sees the notice: resolution + statement, and the
    // wire carries NO reporter identity and NO details.
    const noticesRes = await withSession(bob.cookie).get("/api/me/moderation-notices").expect(200);
    const notices = moderationNoticeListSchema.parse(noticesRes.body) as ModerationNoticeList;
    expect(notices.notices).toHaveLength(1);
    expect(notices.notices[0]?.resolution).toBe("warning");
    expect(notices.notices[0]?.statementOfReason).toBe(
      "We warned the member about their messages.",
    );
    const raw = noticesRes.body as { notices: Record<string, unknown>[] };
    expect("reporterUserId" in (raw.notices[0] as object)).toBe(false);
    expect("details" in (raw.notices[0] as object)).toBe(false);

    // The reporter does NOT see it as their notice (their report view has
    // the resolution + statement through /me/reports instead).
    const aliceReports = await withSession(alice.cookie).get("/api/me/reports").expect(200);
    const aliceList = (aliceReports.body as { reports: Report[] }).reports;
    expect(aliceList[0]?.resolution).toBe("warning");

    // Audit entry: append-only, actor + target + statement.
    const audit = await pool.query(
      `SELECT actor_user_id, target_id, payload FROM audit_log WHERE action = 'moderation_warning'`,
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].actor_user_id).toBe(admin.userId);
    expect(audit.rows[0].target_id).toBe(reportId);
    expect(audit.rows[0].payload.statementOfReason).toBe(
      "We warned the member about their messages.",
    );

    // One action per report: a second one is a neutral 409.
    const twice = await withSession(admin.cookie)
      .post(`/api/admin/reports/${reportId}/action`)
      .send({ action: "dismiss" });
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe("conflict");
  });

  it("suspension and ban set the marker AND revoke the member's sessions", async () => {
    const admin = await member(fresh(), "admin");
    const reporter = await member(fresh());
    const carol = await member(fresh());
    const dave = await member(fresh());

    const carolReport = await report(reporter, carol, "spam_or_scam");
    await withSession(admin.cookie)
      .post(`/api/admin/reports/${carolReport}/action`)
      .send({ action: "suspension", statementOfReason: "Repeated scam links." })
      .expect(200);

    // Marker set + sessions gone: the suspended member is out immediately.
    const carolStatus = await pool.query(
      `SELECT suspended_at IS NOT NULL AS suspended, banned_at IS NOT NULL AS banned FROM users WHERE id = $1`,
      [carol.userId],
    );
    expect(carolStatus.rows[0]).toMatchObject({ suspended: true, banned: false });
    const carolAfter = await withSession(carol.cookie).get("/api/me/reports");
    expect(carolAfter.status).toBe(401);

    const daveReport = await report(reporter, dave, "minor_safety");
    await withSession(admin.cookie)
      .post(`/api/admin/reports/${daveReport}/action`)
      .send({ action: "ban", statementOfReason: "Serious abuse — permanent." })
      .expect(200);
    const daveStatus = await pool.query(
      `SELECT banned_at IS NOT NULL AS banned FROM users WHERE id = $1`,
      [dave.userId],
    );
    expect(daveStatus.rows[0]).toMatchObject({ banned: true });
    const daveAfter = await withSession(dave.cookie).get("/api/me/reports");
    expect(daveAfter.status).toBe(401);
  });

  it("pause/resume invites toggle the budget (spec §3.1); dismiss needs no statement", async () => {
    const admin = await member(fresh(), "admin");
    const reporter = await member(fresh());
    const eve = await member(fresh());
    const frank = await member(fresh());

    const eveReport = await report(reporter, eve, "harassment");
    await withSession(admin.cookie)
      .post(`/api/admin/reports/${eveReport}/action`)
      .send({ action: "pause_invites" })
      .expect(200);
    const paused = await pool.query(`SELECT invite_paused FROM users WHERE id = $1`, [eve.userId]);
    expect(paused.rows[0].invite_paused).toBe(true);
    await withSession(admin.cookie)
      .post(`/api/admin/reports/${eveReport}/action`)
      .send({ action: "resume_invites" })
      .expect(200);
    const resumed = await pool.query(`SELECT invite_paused FROM users WHERE id = $1`, [eve.userId]);
    expect(resumed.rows[0].invite_paused).toBe(false);

    // Dismiss: no statement required, status dismissed, no resolution.
    const frankReport = await report(reporter, frank, "other");
    const dismissed = await withSession(admin.cookie)
      .post(`/api/admin/reports/${frankReport}/action`)
      .send({ action: "dismiss" })
      .expect(200);
    const view = dismissed.body as Record<string, unknown> as ModerationReport;
    expect(view.status).toBe("dismissed");
    expect(view.resolution).toBeNull();
    expect(view.statementOfReason).toBeNull();
  });

  it("the appeal flow end to end: file → queue → resolve → member sees outcome", async () => {
    const admin = await member(fresh(), "admin");
    const grace = await member(fresh());
    const henry = await member(fresh());
    const reportId = await report(grace, henry);

    // Resolve with a warning first (an appeal needs an outcome).
    await withSession(admin.cookie)
      .post(`/api/admin/reports/${reportId}/action`)
      .send({ action: "warning", statementOfReason: "Messages crossed a line." })
      .expect(200);

    // Grace appeals her own resolved report.
    const appeal = await withSession(grace.cookie)
      .post(`/api/me/reports/${reportId}/appeal`)
      .send({ details: "I disagree — the messages were not harassment." })
      .expect(201);
    const filed = appealSchema.parse(appeal.body) as Appeal;
    expect(filed.kind).toBe("appeal");
    expect(filed.status).toBe("submitted");
    expect(filed.reportId).toBe(reportId);

    // A second appeal while one is open: refused (one appeal per report).
    const twice = await withSession(grace.cookie)
      .post(`/api/me/reports/${reportId}/appeal`)
      .send({ details: "Again." });
    expect(twice.status).toBe(409);

    // Someone else's report: the same generic 404 as no report.
    const foreign = await withSession(henry.cookie)
      .post(`/api/me/reports/${reportId}/appeal`)
      .send({ details: "Not mine." });
    expect(foreign.status).toBe(404);

    // The admin queue carries it; resolving it syncs the report's fast path.
    const queue = await withSession(admin.cookie).get("/api/admin/appeals").expect(200);
    const appeals = appealListSchema.parse(queue.body) as AppealList;
    expect(appeals.appeals.some((entry) => entry.id === filed.id)).toBe(true);

    const resolved = await withSession(admin.cookie)
      .post(`/api/admin/appeals/${filed.id}/action`)
      .send({
        status: "rejected",
        statementOfReason: "We reviewed the thread — the warning stands.",
      })
      .expect(200);
    const outcome = appealSchema.parse(resolved.body) as Appeal;
    expect(outcome.status).toBe("rejected");
    expect(outcome.statementOfReason).toBe("We reviewed the thread — the warning stands.");

    // Grace sees the outcome + statement on her own appeal.
    const own = await withSession(grace.cookie).get("/api/me/appeals").expect(200);
    const ownList = appealListSchema.parse(own.body) as AppealList;
    expect(ownList.appeals[0]?.status).toBe("rejected");
    expect(ownList.appeals[0]?.statementOfReason).toBe(
      "We reviewed the thread — the warning stands.",
    );

    // The report's appealStatus synced.
    const { rows } = await pool.query(`SELECT appeal_status FROM reports WHERE id = $1`, [
      reportId,
    ]);
    expect(rows[0].appeal_status).toBe("rejected");
  });

  it("complaints (DSA Art. 20) need no report and resolve like appeals", async () => {
    const admin = await member(fresh(), "admin");
    const ivan = await member(fresh());

    const complaint = await withSession(ivan.cookie)
      .post("/api/me/appeals")
      .send({ details: "The service misled me about my data." })
      .expect(201);
    const filed = appealSchema.parse(complaint.body) as Appeal;
    expect(filed.kind).toBe("complaint");
    expect(filed.reportId).toBeNull();

    const resolved = await withSession(admin.cookie)
      .post(`/api/admin/appeals/${filed.id}/action`)
      .send({ status: "upheld", statementOfReason: "We corrected the explanation." })
      .expect(200);
    const outcome = appealSchema.parse(resolved.body) as Appeal;
    expect(outcome.status).toBe("upheld");

    // Ivan sees it; the admin audit carries the resolution.
    const own = await withSession(ivan.cookie).get("/api/me/appeals").expect(200);
    expect((own.body as AppealList).appeals[0]?.status).toBe("upheld");
    const audit = await pool.query(
      `SELECT 1 FROM audit_log WHERE action = 'appeal_upheld' AND target_id = $1`,
      [filed.id],
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("the transparency endpoint is public and aggregate-only", async () => {
    const res = await http().get("/api/transparency").expect(200);
    const metrics = transparencyMetricsSchema.parse(res.body) as TransparencyMetrics;

    // The counts include this suite's filings (this year), and the
    // gender-balance shares sum to the active member base.
    expect(metrics.reportsReceived).toBeGreaterThan(0);
    expect(metrics.periodStart.endsWith("-01-01")).toBe(true);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM users WHERE deleted_at IS NULL`,
    );
    const balance = metrics.genderBalance;
    expect(balance.women + balance.men + balance.nonbinary + balance.undisclosed).toBe(
      rows[0].n as number,
    );

    // No per-member data can ride through: the contract has no field for
    // one (strip-check — unknown keys are removed).
    const raw = res.body as Record<string, unknown>;
    expect("users" in raw).toBe(false);
    expect("emails" in raw).toBe(false);
  });
});
