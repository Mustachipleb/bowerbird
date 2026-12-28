import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  conversationListSchema,
  dailySetSchema,
  type ConversationList,
  type DailySet,
} from "@bowerbird/contracts";
import { brusselsDay } from "../../src/matching/brussels-day.js";
import { DailySetsService } from "../../src/matching/daily-sets.service.js";
import { SafetyService } from "../../src/trust/safety.service.js";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * M5 trust integration tests (TODO P3-1) — blocks wired into M3
 * eligibility/day-sets/interests and M4 messaging, over real HTTP against a
 * real Postgres (full app stack; JOBS_ENABLED=false is forced by
 * test/setup-test-env.ts).
 *
 * Covers: blocked pairs are excluded from daily sets in BOTH directions
 * (bilateral hiding — the graceful absence, never explained), a block after
 * generation drops the card at read time, blocked pairs cannot say yes or
 * message (one generic envelope — no leakage), a block closes the pair's
 * conversation neutrally (same template as a member-tapped close, no
 * "who closed"), suspended members are excluded from eligibility and
 * cannot receive interest, unblocking restores eligibility (the closed
 * conversation stays closed — an ending is an ending), and the block
 * service's own validation (self/unknown/idempotent/symmetric reads).
 *
 * Roster (creation order matters — daily sets are generated on first read):
 * - a (woman), b (man), c (man): rich, mutually eligible — the block pair.
 * - d (woman), e (man): rich — the block-prevents-match pair.
 * - f (woman), e: the match-then-block conversation pair (see test 6).
 * - g (man): reads a fresh set after the blocks — eligibility assertions.
 * - s: suspended (moderation marker) — eligibility exclusion.
 */

interface Member {
  userId: string;
  cookie: string;
}

const CONVERSATION_KEYS = [
  "archivedAt",
  "closedAt",
  "id",
  "lastActivityAt",
  "matchId",
  "openedAt",
  "prompt",
  "status",
  "withUser",
].sort();

describe("Trust: blocks wired into matching + messaging (integration)", () => {
  let app: INestApplication;
  let pool: Pool;
  let safety: SafetyService;
  let dailySets: DailySetsService;

  beforeAll(async () => {
    // Env (MAIL_MODE=memory, JOBS_ENABLED=false, …) is fixed by
    // test/setup-test-env.ts before this file's imports.
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
    safety = app.get(SafetyService);
    dailySets = app.get(DailySetsService);
  });

  afterAll(async () => {
    await pool?.end();
    await app?.close();
  });

  // --- fixtures & helpers ----------------------------------------------------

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

  /**
   * A rich, mutually eligible declaration set: shares intent/language/
   * values/city and is attraction-compatible with the opposite roster.
   */
  async function insertRichProfile(
    userId: string,
    gender: "man" | "woman",
    attraction: string[],
    birthYear: number,
  ): Promise<void> {
    await pool.query(
      `INSERT INTO profiles (user_id, gender, pronouns, attraction, languages, intent,
                              relationship_style, birth_year, city, bio, questionnaire)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        userId,
        gender,
        gender === "woman" ? "she/her" : "he/him",
        JSON.stringify(attraction),
        JSON.stringify(["nl"]),
        "relationship",
        "monogamous",
        birthYear,
        "Gent",
        "Test bio",
        JSON.stringify({ values: ["honesty", "humor"] }),
      ],
    );
  }

  const http = () => request(app.getHttpServer());
  const withSession = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    post: (url: string) => http().post(url).set("Cookie", cookie),
  });

  /** Today's set for a member, parsed through the contract. */
  async function todaySet(memberCookie: string): Promise<DailySet> {
    const res = await withSession(memberCookie).get("/api/me/introductions/today").expect(200);
    return dailySetSchema.parse(res.body);
  }

  /** The conversation list for a member, parsed through the contract. */
  async function conversationList(memberCookie: string): Promise<ConversationList> {
    const res = await withSession(memberCookie).get("/api/me/conversations").expect(200);
    return conversationListSchema.parse(res.body);
  }

  // --- members ----------------------------------------------------------------

  let a!: Member;
  let b!: Member;
  let c!: Member;
  let d!: Member;
  let e!: Member;
  let f!: Member;
  let g!: Member;
  let s!: Member;

  // --- 1. blocks exclude both directions from daily sets -----------------------

  it("a and b are mutually eligible before any block (the baseline)", async () => {
    a = await member("a@example.org");
    b = await member("b@example.org");
    c = await member("c@example.org");
    await insertRichProfile(a.userId, "woman", ["men"], 1990);
    await insertRichProfile(b.userId, "man", ["women"], 1988);
    await insertRichProfile(c.userId, "man", ["women"], 1992);

    // a's first read generates a's set: b and c are eligible (both men).
    const setA = await todaySet(a.cookie);
    const idsA = setA.introductions.map((entry) => entry.candidate.userId);
    expect(idsA).toContain(b.userId);
    expect(idsA).toContain(c.userId);
  });

  it("a blocks b — b disappears from a's set AND from b's set (bilateral hiding)", async () => {
    await safety.block(a.userId, b.userId);

    // a's set was generated before the block; the read now drops b's card
    // (graceful absence — the set is never recomputed, the read filters).
    const setA = await todaySet(a.cookie);
    const idsA = setA.introductions.map((entry) => entry.candidate.userId);
    expect(idsA).not.toContain(b.userId);
    expect(idsA).toContain(c.userId);

    // b's first read generates b's set: a is hidden from b too (the block
    // is bilateral) — b sees nobody else (c is a man, not eligible for b).
    const setB = await todaySet(b.cookie);
    const idsB = setB.introductions.map((entry) => entry.candidate.userId);
    expect(idsB).not.toContain(a.userId);
  });

  it("the absence is never explained — the envelopes carry no block state", async () => {
    // b trying to say yes to a gets the SAME generic 404 as any
    // "not in your set" failure: no "blocked", no reason, no leak.
    const res = await withSession(b.cookie).post("/api/me/interests").send({ toUserId: a.userId });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("not_found");
    expect(res.body.message).toBe("This member is not in your introductions today");
    // And the wire carries nothing about the block: the set has no block
    // fields (the contract strips unknown keys — nothing can ride through).
    const setB = await todaySet(b.cookie);
    expect(Object.keys(setB).sort()).toEqual(
      ["closure", "date", "introductions", "outgoingInterestUsed", "pendingInterest", "resting"].sort(),
    );
  });

  it("a blocked pair cannot form a match (a says yes → 404; b says yes → 404)", async () => {
    // a → b: a's set row for b still exists (generated before the block),
    // but the block gate rejects it with the generic 404.
    const resAB = await withSession(a.cookie)
      .post("/api/me/interests")
      .send({ toUserId: b.userId });
    expect(resAB.status).toBe(404);
    expect(resAB.body.code).toBe("not_found");

    // No match exists for the pair.
    const { rows } = await pool.query(
      `SELECT 1 FROM matches WHERE (user_low_id = $1 AND user_high_id = $2)
                                     OR (user_low_id = $2 AND user_high_id = $1)`,
      [a.userId, b.userId],
    );
    expect(rows).toHaveLength(0);
  });

  // --- 2. a block prevents match formation via a pending round -------------------

  it("d blocks c mid-round — the reciprocal yes is refused and no match forms", async () => {
    d = await member("d@example.org");
    e = await member("e@example.org");
    await insertRichProfile(d.userId, "woman", ["men"], 1991);
    await insertRichProfile(e.userId, "man", ["women"], 1987);

    // c says yes to d first (d is in c's eligible world: d is a woman) —
    // a pending round that could complete into a match.
    await todaySet(c.cookie);
    const interestCD = await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: d.userId });
    expect(interestCD.status).toBe(201);

    // d blocks c — the round is dead before it can complete.
    await safety.block(d.userId, c.userId);

    // d's reciprocal yes is refused (generic 404 — no leak): a blocked
    // pair can never form a match, even mid-round.
    const interestDC = await withSession(d.cookie)
      .post("/api/me/interests")
      .send({ toUserId: c.userId });
    expect(interestDC.status).toBe(404);
    expect(interestDC.body.code).toBe("not_found");

    const { rows } = await pool.query(
      `SELECT 1 FROM matches WHERE (user_low_id = $1 AND user_high_id = $2)
                                     OR (user_low_id = $2 AND user_high_id = $1)`,
      [c.userId, d.userId],
    );
    expect(rows).toHaveLength(0);
  });

  // --- 3. a block closes an existing conversation neutrally ----------------------

  it("f and e match — then f blocks e: the conversation closes neutrally for both", async () => {
    f = await member("f@example.org");
    await insertRichProfile(f.userId, "woman", ["men"], 1989);

    // f and e match (both eligible: f woman → e man; e man → f woman).
    await todaySet(f.cookie);
    await todaySet(e.cookie);
    await withSession(f.cookie).post("/api/me/interests").send({ toUserId: e.userId }).expect(201);
    await withSession(e.cookie).post("/api/me/interests").send({ toUserId: f.userId }).expect(201);

    const before = await conversationList(f.cookie);
    expect(before.conversations).toHaveLength(1);
    const conversationId = before.conversations[0]?.id as string;
    expect(before.conversations[0]?.status).toBe("active");

    // f blocks e — the conversation ends with the SAME neutral template a
    // member-tapped close uses (no "blocked" variant exists to leak with).
    await safety.block(f.userId, e.userId);

    for (const cookie of [f.cookie, e.cookie]) {
      const list = await conversationList(cookie);
      expect(list.conversations).toHaveLength(1);
      expect(list.conversations[0]?.status).toBe("closed");
      // No "who closed" anywhere on the wire (the contract strips it even
      // if a buggy service attached one).
      expect(Object.keys(list.conversations[0] as object).sort()).toEqual(CONVERSATION_KEYS);
    }

    // The closed conversation rejects sends — for both members.
    const sendF = await withSession(f.cookie)
      .post(`/api/me/conversations/${conversationId}/messages`)
      .send({ body: "hi" });
    expect(sendF.status).toBe(409);
    const sendE = await withSession(e.cookie)
      .post(`/api/me/conversations/${conversationId}/messages`)
      .send({ body: "hi" });
    expect(sendE.status).toBe(409);
  });

  // --- 4. suspended members are excluded from eligibility ------------------------

  it("a suspended member is never introduced and cannot receive interest", async () => {
    g = await member("g@example.org");
    s = await member("s@example.org");
    await insertRichProfile(s.userId, "man", ["women"], 1986);
    // g is a woman attracted to men: s IS eligible for her — the only
    // reason s is absent is the suspension (the assertion is meaningful).
    await insertRichProfile(g.userId, "woman", ["men"], 1993);

    // Suspend s.
    await pool.query(`UPDATE users SET suspended_at = now() WHERE id = $1`, [s.userId]);

    // g's fresh set: s is excluded (the directory never returns them),
    // while the other eligible men still appear (generation worked).
    const setG = await todaySet(g.cookie);
    const idsG = setG.introductions.map((entry) => entry.candidate.userId);
    expect(idsG).not.toContain(s.userId);
    expect(idsG.length).toBeGreaterThan(0);

    // g trying to say yes to s: the generic 404 (suspended shares the
    // "not available" envelope — no enumeration).
    const res = await withSession(g.cookie).post("/api/me/interests").send({ toUserId: s.userId });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("not_found");

    // Unsuspend again — s stays out of the remaining tests either way.
    await pool.query(`UPDATE users SET suspended_at = NULL WHERE id = $1`, [s.userId]);
  });

  // --- 5. unblocking restores eligibility ----------------------------------------

  it("unblocking a and b restores eligibility on the next generation day", async () => {
    await safety.unblock(a.userId, b.userId);

    const tomorrow = brusselsDay(new Date(Date.now() + 86_400_000));
    const result = await dailySets.generateForDay(tomorrow, a.userId);
    expect(result.rows).toBeGreaterThan(0);

    const { rows } = await pool.query(
      `SELECT candidate_user_id FROM daily_introductions
       WHERE viewer_user_id = $1 AND day = $2`,
      [a.userId, tomorrow],
    );
    const ids = rows.map((row) => row.candidate_user_id as string);
    expect(ids).toContain(b.userId);
  });

  // --- 6. the block service's own contract ---------------------------------------

  it("blocks validate self/unknown targets and are idempotent + symmetric", async () => {
    // Self-block: rejected.
    await expect(safety.block(a.userId, a.userId)).rejects.toMatchObject({
      response: { code: "validation_failed" },
    });
    // Unknown/erased/suspended target: one 404 envelope.
    await expect(
      safety.block(a.userId, "9f8e7d6c-5b4a-3210-9876-543210fedcba"),
    ).rejects.toMatchObject({ response: { code: "not_found" } });

    // Idempotent: blocking twice leaves one row.
    await safety.block(a.userId, b.userId);
    await safety.block(a.userId, b.userId);
    const { rows } = await pool.query(
      `SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2`,
      [a.userId, b.userId],
    );
    expect(rows).toHaveLength(1);

    // Symmetric reads: either direction is "blocked between".
    expect(await safety.isBlockedBetween(a.userId, b.userId)).toBe(true);
    expect(await safety.isBlockedBetween(b.userId, a.userId)).toBe(true);
    expect(await safety.isBlockedBetween(a.userId, c.userId)).toBe(false);

    // The viewer set is symmetric too (blocker + blocked).
    const setForA = await safety.blockedSetForViewer(a.userId);
    expect(setForA.has(b.userId)).toBe(true);
    const setForB = await safety.blockedSetForViewer(b.userId);
    expect(setForB.has(a.userId)).toBe(true);

    // Unblock: the pair is eligible again.
    await safety.unblock(a.userId, b.userId);
    expect(await safety.isBlockedBetween(a.userId, b.userId)).toBe(false);
    // Unblocking a stranger is a no-op (no error).
    await safety.unblock(a.userId, c.userId);
  });
});
