import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  dailySetSchema,
  introductionHistorySchema,
  matchListSchema,
  type DailySet,
  type IntroductionHistory,
  type MatchList,
} from "@bowerbird/contracts";
import { brusselsDay } from "../../src/matching/brussels-day.js";
import { DailySetsService } from "../../src/matching/daily-sets.service.js";
import { PhotosService } from "../../src/photos/photos.service.js";
import { prepareDatabase, testPool } from "../helpers/db.js";
import { buildPlainJpeg } from "../helpers/images.js";

/**
 * M3 matching integration tests (TODO P1-3) — daily sets, interest rounds
 * and matches over real HTTP against a real Postgres (full app stack;
 * JOBS_ENABLED=false is forced by test/setup-test-env.ts, so generation is
 * driven directly and no background scheduler can race the assertions).
 *
 * Covers: the full bilateral flow (A sees B → A yes → B sees A → B yes →
 * match), the one-interest-per-day rule, expiry closure, the privacy floor
 * (no email/dealbreakers/scores anywhere), no leakage of pending interests,
 * session guards, ownership, photo access lifting, generation idempotency
 * and ghost-card dropping.
 *
 * Roster (creation order matters — day-1 sets are generated on first read):
 * - A, B: rich declarations, mutually eligible, become the matched pair.
 * - C, D, E, F: undeclared (locale fallback) — C sends the expiring yes.
 * - Z: created later; never opens a set (precondition + photo-deny cases).
 */

interface Member {
  userId: string;
  cookie: string;
}

const CANDIDATE_VIEW_KEYS = [
  "bio",
  "birthYear",
  "city",
  "gender",
  "languages",
  "photoIds",
  "pronouns",
  "userId",
].sort();

const UNKNOWN_UUID = "9f8e7d6c-5b4a-3210-9876-543210fedcba";

describe("Matching: daily sets + interest rounds (integration)", () => {
  let app: INestApplication;
  let pool: Pool;
  let dailySets: DailySetsService;

  const today = brusselsDay();

  beforeAll(async () => {
    // Env (MAIL_MODE=memory, JOBS_ENABLED=false, …) is fixed by
    // test/setup-test-env.ts before this file's imports.
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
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
   * A rich, mutually eligible declaration set (why-bullet fodder): both
   * members share intent/language/values/city and are attraction-compatible.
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
    delete: (url: string) => http().delete(url).set("Cookie", cookie),
  });

  /** Deep key/value scan: nothing behavioural, private or scored may leak. */
  function assertNoPrivateData(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) assertNoPrivateData(item);
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        expect(key).not.toMatch(
          /email|dealbreaker|questionnaire|band|score|rank|count|exposure|metric/i,
        );
        assertNoPrivateData(child);
      }
    }
    if (typeof value === "string") {
      expect(value).not.toContain("@example.org");
    }
  }

  // --- members ----------------------------------------------------------------

  // Assigned by the first tests that create them; later tests read them.
  let a!: Member;
  let b!: Member;
  let c!: Member;
  let d!: Member;
  let e!: Member;
  let f!: Member;
  let z!: Member;
  let matchId: string;

  // --- 1. session guards ---------------------------------------------------

  it("guards every matching endpoint (401 without a session)", async () => {
    for (const res of [
      await http().get("/api/me/introductions/today"),
      await http().get("/api/me/introductions/history"),
      await http().post("/api/me/interests").send({ toUserId: UNKNOWN_UUID }),
      await http().get("/api/me/matches"),
      await http().get(`/api/photos/${UNKNOWN_UUID}`),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("unauthorized");
    }
  });

  // --- 2. daily set: generation, privacy floor, never padded -----------------

  it("creates A and B and generates their first daily sets on demand", async () => {
    a = await member("a@example.org");
    b = await member("b@example.org");
    await insertRichProfile(a.userId, "woman", ["men"], 1990);
    await insertRichProfile(b.userId, "man", ["women"], 1988);

    const res = await withSession(a.cookie).get("/api/me/introductions/today").expect(200);
    const set = dailySetSchema.parse(res.body) as DailySet;
    expect(set.date).toBe(today);
    // Only B is eligible — the set is never padded to 3 (product decision:
    // fewer eligible → show all available, never fake).
    expect(set.introductions).toHaveLength(1);
    expect(set.introductions[0]?.candidate.userId).toBe(b.userId);
    expect(set.outgoingInterestUsed).toBe(false);
    expect(set.pendingInterest).toBeNull();
    expect(set.closure).toBeNull();

    // The why bullets name concrete shared declarations — never a score.
    const keys = set.introductions[0]?.why.map((bullet) => bullet.key).sort();
    expect(keys).toEqual(["sameCity", "sharedIntent", "sharedLanguage", "sharedValues"].sort());

    // B's set mirrors: only A (mutual eligibility).
    const bRes = await withSession(b.cookie).get("/api/me/introductions/today").expect(200);
    const bSet = dailySetSchema.parse(bRes.body) as DailySet;
    expect(bSet.introductions.map((i) => i.candidate.userId)).toEqual([a.userId]);
  });

  it("exposes only the privacy-floor candidate view (no email, no scores, no metrics)", async () => {
    const res = await withSession(a.cookie).get("/api/me/introductions/today").expect(200);
    const candidate = (res.body as DailySet).introductions[0]?.candidate;
    expect(Object.keys(candidate ?? {}).sort()).toEqual(CANDIDATE_VIEW_KEYS);
    // Nothing behavioural, private or scored anywhere in the payload:
    assertNoPrivateData(res.body);
  });

  it("generation is idempotent — a second run never reshuffles or duplicates", async () => {
    const before = await withSession(a.cookie).get("/api/me/introductions/today").expect(200);
    // Re-running the whole day (what the 04:00 job and an operator script do):
    const again = await dailySets.generateForDay(today);
    expect(again).toEqual({ viewers: 0, rows: 0 });
    const after = await withSession(a.cookie).get("/api/me/introductions/today").expect(200);
    // What was shown stays shown — byte-identical.
    expect(after.body).toEqual(before.body);
  });

  // --- 3. the full bilateral flow --------------------------------------------

  it("A says yes to B — accepted, pending, and invisible to B", async () => {
    const res = await withSession(a.cookie)
      .post("/api/me/interests")
      .send({ toUserId: b.userId })
      .expect(201);
    expect(res.body).toEqual({ accepted: true });

    const aSet = dailySetSchema.parse(
      (await withSession(a.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(aSet.outgoingInterestUsed).toBe(true);
    // The 7-day pending window (INTEREST_TTL_DAYS).
    const pending = aSet.pendingInterest;
    expect(pending).not.toBeNull();
    const expires = new Date((pending as NonNullable<typeof pending>).expiresAt).getTime();
    expect(expires).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect(expires).toBeLessThan(Date.now() + 8 * 86_400_000);
    expect(aSet.closure).toBeNull();

    // B is never told: no used, no pending, no closure — nothing about A's yes.
    const bSet = dailySetSchema.parse(
      (await withSession(b.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(bSet.outgoingInterestUsed).toBe(false);
    expect(bSet.pendingInterest).toBeNull();
    expect(bSet.closure).toBeNull();
  });

  it("B says yes to A — the match forms silently, identically for both", async () => {
    // The acceptance body is identical whether or not the recipient already
    // said yes — no information about the recipient's state leaks (spec §4.3).
    const res = await withSession(b.cookie)
      .post("/api/me/interests")
      .send({ toUserId: a.userId })
      .expect(201);
    expect(res.body).toEqual({ accepted: true });

    const aSet = dailySetSchema.parse(
      (await withSession(a.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    const bSet = dailySetSchema.parse(
      (await withSession(b.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(aSet.closure).toEqual({ outcome: "matched", matchId: expect.any(String) });
    expect(bSet.closure).toEqual(aSet.closure);
    expect(aSet.pendingInterest).toBeNull();
    expect(bSet.pendingInterest).toBeNull();
    // What was shown stays shown: the matched pair is still in today's sets.
    expect(aSet.introductions.map((i) => i.candidate.userId)).toContain(b.userId);
    matchId = (aSet.closure as { outcome: "matched"; matchId: string }).matchId;
  });

  it("both members see the match behind the same privacy floor", async () => {
    const aMatches = matchListSchema.parse(
      (await withSession(a.cookie).get("/api/me/matches").expect(200)).body,
    ) as MatchList;
    const bMatches = matchListSchema.parse(
      (await withSession(b.cookie).get("/api/me/matches").expect(200)).body,
    ) as MatchList;
    expect(aMatches.matches).toHaveLength(1);
    expect(bMatches.matches).toHaveLength(1);
    expect(aMatches.matches[0]?.id).toBe(matchId);
    expect(aMatches.matches[0]?.status).toBe("active");
    expect(aMatches.matches[0]?.withUser.userId).toBe(b.userId);
    expect(bMatches.matches[0]?.withUser.userId).toBe(a.userId);
    // The match view uses the introduction privacy floor.
    expect(Object.keys(aMatches.matches[0]?.withUser ?? {}).sort()).toEqual(CANDIDATE_VIEW_KEYS);
    assertNoPrivateData(aMatches);
    assertNoPrivateData(bMatches);
  });

  it("history shows the matched round with the match link (sender + recipient)", async () => {
    for (const m of [a, b]) {
      const res = await withSession(m.cookie).get("/api/me/introductions/history").expect(200);
      const history = introductionHistorySchema.parse(res.body) as IntroductionHistory;
      expect(history.entries).toEqual([{ date: today, outcome: "matched", matchId }]);
    }
  });

  it("re-interested in a matched member is a 409 (matched pairs never re-introduce)", async () => {
    const res = await withSession(a.cookie)
      .post("/api/me/interests")
      .send({ toUserId: b.userId })
      .expect(409);
    expect(res.body.code).toBe("conflict");
  });

  // --- 4. one interest per day + request preconditions ------------------------

  it("allows at most one outgoing interest per day (DB-enforced)", async () => {
    c = await member("c@example.org");
    d = await member("d@example.org");
    e = await member("e@example.org");
    f = await member("f@example.org");

    // C's first read generates the set: A, B, D, E, F are all eligible
    // (5 = the target size; undeclared members are unconstrained but still
    // language-compatible via the locale fallback).
    const cSet = dailySetSchema.parse(
      (await withSession(c.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(cSet.introductions.map((i) => i.candidate.userId).sort()).toEqual(
      [a.userId, b.userId, d.userId, e.userId, f.userId].sort(),
    );

    // The request schema strips unknown fields (defense-in-depth: there is
    // no "pass" — interest is only ever yes).
    await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: d.userId, pass: true })
      .expect(201);

    // A second outgoing interest the same day — to anyone — is refused.
    const second = await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: e.userId })
      .expect(409);
    expect(second.body.code).toBe("conflict");

    // Re-interested in the same candidate (an earlier round) is also refused.
    const again = await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: d.userId })
      .expect(409);
    expect(again.body.code).toBe("conflict");
  });

  it("validates the interest request (uuid shape, no self, existing members only)", async () => {
    await withSession(c.cookie).post("/api/me/interests").send({}).expect(400);
    await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: "not-a-uuid" })
      .expect(400);
    // Self-interest is refused explicitly.
    await withSession(c.cookie).post("/api/me/interests").send({ toUserId: c.userId }).expect(400);
    // Unknown member: the same generic envelope as "not in your set" —
    // no account enumeration (spec §6). (The one-per-day rule cannot mask
    // this: the recipient check runs first.)
    const res = await withSession(c.cookie)
      .post("/api/me/interests")
      .send({ toUserId: UNKNOWN_UUID })
      .expect(404);
    expect(res.body.code).toBe("not_found");
  });

  it("interest in a member outside today's set is refused", async () => {
    // Z never opened a set — the precondition (recipient must be in the
    // sender's current daily set) holds for nobody, so every target 404s.
    z = await member("z@example.org");
    const res = await withSession(z.cookie)
      .post("/api/me/interests")
      .send({ toUserId: a.userId })
      .expect(404);
    expect(res.body.code).toBe("not_found");
  });

  // --- 5. expiry closure ------------------------------------------------------

  it("an expired pending interest closes neutrally — sender only", async () => {
    // Backdate C's pending interest (C → D, never reciprocated).
    await pool.query(`UPDATE interests SET expires_at = $1 WHERE from_user_id = $2`, [
      new Date(Date.now() - 86_400_000),
      c.userId,
    ]);

    const cSet = dailySetSchema.parse(
      (await withSession(c.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(cSet.pendingInterest).toBeNull();
    expect(cSet.closure).toEqual({ outcome: "closed", matchId: null });
    expect(cSet.outgoingInterestUsed).toBe(true); // today's yes is still spent

    // History: the neutral closure, dated the day the round expired.
    const history = introductionHistorySchema.parse(
      (await withSession(c.cookie).get("/api/me/introductions/history").expect(200)).body,
    ) as IntroductionHistory;
    expect(history.entries).toEqual([
      { date: brusselsDay(new Date(Date.now() - 86_400_000)), outcome: "closed", matchId: null },
    ]);

    // D is never told: no closure, no pending, no history entry.
    const dSet = dailySetSchema.parse(
      (await withSession(d.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    expect(dSet.pendingInterest).toBeNull();
    expect(dSet.closure).toBeNull();
    expect(dSet.outgoingInterestUsed).toBe(false);
    const dHistory = introductionHistorySchema.parse(
      (await withSession(d.cookie).get("/api/me/introductions/history").expect(200)).body,
    ) as IntroductionHistory;
    expect(dHistory.entries).toEqual([]);
  });

  // --- 6. matched pairs are never re-introduced (next day) ---------------------

  it("generates the next day's sets without matched pairs", async () => {
    // 36h ahead — always a later Europe/Brussels day, DST-safe.
    const day2 = brusselsDay(new Date(Date.now() + 36 * 3600_000));
    const result = await dailySets.generateForDay(day2);
    // A, B, C, D, E, F, Z all lack a day-2 set; every pool is non-empty.
    expect(result.viewers).toBe(7);

    const { rows } = await pool.query(
      `SELECT candidate_user_id FROM daily_introductions WHERE viewer_user_id = $1 AND day = $2`,
      [a.userId, day2],
    );
    const candidates = rows.map((r) => r.candidate_user_id as string);
    // B is matched with A — never re-introduced. The rest are eligible
    // (5 = the target size, so the whole pool shows).
    expect(candidates).not.toContain(b.userId);
    expect(candidates.sort()).toEqual([c.userId, d.userId, e.userId, f.userId, z.userId].sort());
  });

  // --- 7. photo access (owner-only lifted safely) ------------------------------

  it("lifts photo access to today's introductions and matches — and nothing else", async () => {
    // A uploads a photo through the real pipeline.
    const upload = await withSession(a.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(), "test.jpg")
      .expect(201);
    const photoId = upload.body.id as string;

    // Owner: the M2 route still works.
    await withSession(a.cookie).get(`/api/me/photos/${photoId}`).expect(200);

    // B (A is in B's today set) can fetch the bytes through the M3 route.
    const bView = await withSession(b.cookie).get(`/api/photos/${photoId}`).expect(200);
    expect(bView.headers["content-type"]).toBe("image/jpeg");

    // Z never generated a set and has no match with A — refused, with the
    // same 404 envelope as "no such photo" (no existence leakage).
    await withSession(z.cookie).get(`/api/photos/${photoId}`).expect(404);

    // Unknown photo id: 404, same envelope.
    await withSession(b.cookie).get(`/api/photos/${UNKNOWN_UUID}`).expect(404);

    // Ownership stays owner-only for management: B cannot read or delete
    // A's photo through the owner route.
    await withSession(b.cookie).get(`/api/me/photos/${photoId}`).expect(404);
    await withSession(b.cookie).delete(`/api/me/photos/${photoId}`).expect(404);
  });

  it("serves a soft-deleted owner's photo to no one", async () => {
    // C uploads while still active, then is erased.
    const cUpload = await withSession(c.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(), "c.jpg")
      .expect(201);
    const cPhotoId = cUpload.body.id as string;
    await pool.query(`UPDATE users SET deleted_at = now() WHERE id = $1`, [c.userId]);

    // The erased owner's bytes are gone for everyone (the row outlives soft
    // deletion until M5 hard-deletes).
    const photos = app.get(PhotosService);
    expect(await photos.getForViewer(a.userId, cPhotoId)).toBeNull();
    expect(await photos.getForViewer(d.userId, cPhotoId)).toBeNull();
    expect(await photos.getForViewer(c.userId, cPhotoId)).toBeNull();
    // The erased member's own session is dead too (deleted accounts cannot act).
    await withSession(c.cookie).get(`/api/me/photos/${cPhotoId}`).expect(401);
    // D's own photo (uploaded above by D? no — D has none) — sanity: the
    // owner route is unaffected for active members.
    const dUpload = await withSession(d.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(), "d.jpg")
      .expect(201);
    await withSession(d.cookie).get(`/api/me/photos/${dUpload.body.id}`).expect(200);
    // B can see D's photo: D is in B's… actually B's day-1 set is [A] only
    // (generated before D existed) — so this must be a 404.
    await withSession(b.cookie).get(`/api/photos/${dUpload.body.id}`).expect(404);
  });

  // --- 8. ghost cards are dropped, never surfaced ------------------------------

  it("drops ghost cards when a candidate was erased after generation", async () => {
    // C is soft-deleted (previous test). Insert a stale day-1 row pointing at
    // C and verify the read drops the card instead of surfacing a ghost.
    await pool.query(
      `INSERT INTO daily_introductions (viewer_user_id, candidate_user_id, day, alignment_band, why)
       VALUES ($1, $2, $3, 'medium', $4::jsonb)`,
      [
        a.userId,
        c.userId,
        today,
        JSON.stringify([{ key: "sharedLanguage", params: { language: "nl" } }]),
      ],
    );
    const set = dailySetSchema.parse(
      (await withSession(a.cookie).get("/api/me/introductions/today").expect(200)).body,
    ) as DailySet;
    // B's card remains; C's ghost row is dropped.
    expect(set.introductions.map((i) => i.candidate.userId)).toEqual([b.userId]);
  });

  // --- 9. privacy floor across every endpoint ----------------------------------

  it("no matching endpoint exposes email or private declaration data", async () => {
    for (const path of [
      "/api/me/introductions/today",
      "/api/me/introductions/history",
      "/api/me/matches",
    ]) {
      const res = await withSession(a.cookie).get(path).expect(200);
      assertNoPrivateData(res.body);
    }
  });
});
