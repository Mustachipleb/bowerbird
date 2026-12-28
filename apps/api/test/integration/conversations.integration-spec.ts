import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { MailService } from "../../src/auth/mail.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  CONVERSATION_MAX_MESSAGE_LENGTH,
  conversationListSchema,
  conversationSchema,
  messageListSchema,
  notificationPreferencesSchema,
  type Conversation,
  type ConversationList,
  type MessageList,
  type NotificationPreferences,
} from "@bowerbird/contracts";
import { ConversationsService } from "../../src/conversations/conversations.service.js";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * M4 conversation integration tests (TODO P2-2) — the full lifecycle over
 * real HTTP against a real Postgres (full app stack; JOBS_ENABLED=false is
 * forced by test/setup-test-env.ts, so the retention passes are driven
 * directly and no background scheduler can race the assertions;
 * MAIL_MODE=memory captures the opt-in notification emails).
 *
 * Covers: match → conversation opens automatically (with the deterministic
 * shared-prompt opener), ensure-on-read for matches that predate M4, the
 * message thread + ownership + validation, the one-tap graceful close
 * (neutral for both, no "who closed" anywhere, closed rejects sends),
 * dormancy archiving + restore + retention purge, the notification
 * preferences (default off) and the opt-in notification behaviour (no
 * "liked you" kind exists — the template table cannot carry one).
 *
 * Roster (creation order matters — daily sets are generated on first read):
 * - A, B: rich declarations, mutually eligible — the main matched pair.
 * - C, D: undeclared; C's match is seeded directly (legacy ensure-open).
 * - E, F: rich declarations — the opt-in "new match" email pair.
 * - G, H: rich declarations — the opt-in "new message" email pair.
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

const MESSAGE_KEYS = ["body", "conversationId", "createdAt", "id", "senderId"].sort();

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

describe("Conversations: lifecycle + notifications (integration)", () => {
  let app: INestApplication;
  let pool: Pool;
  let conversations: ConversationsService;
  let mail: MailService;

  beforeAll(async () => {
    // Env (MAIL_MODE=memory, JOBS_ENABLED=false, …) is fixed by
    // test/setup-test-env.ts before this file's imports.
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
    conversations = app.get(ConversationsService);
    mail = app.get(MailService);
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
   * A rich, mutually eligible declaration set (prompt fodder): both members
   * share intent/language/values/city and are attraction-compatible.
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
    put: (url: string) => http().put(url).set("Cookie", cookie),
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
          /email|dealbreaker|questionnaire|band|score|rank|count|exposure|metric|readAt|online|typing/i,
        );
        assertNoPrivateData(child);
      }
    }
    if (typeof value === "string") {
      expect(value).not.toContain("@example.org");
    }
  }

  /** Form a match over HTTP: generate both daily sets, then both "yes"es. */
  async function formMatch(x: Member, y: Member): Promise<string> {
    await withSession(x.cookie).get("/api/me/introductions/today").expect(200);
    await withSession(y.cookie).get("/api/me/introductions/today").expect(200);
    await withSession(x.cookie).post("/api/me/interests").send({ toUserId: y.userId }).expect(201);
    await withSession(y.cookie).post("/api/me/interests").send({ toUserId: x.userId }).expect(201);
    const list = conversationListSchema.parse(
      (await withSession(x.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    const match = list.conversations[0];
    expect(match).toBeDefined();
    return match?.id as string;
  }

  // --- members ----------------------------------------------------------------

  let a!: Member;
  let b!: Member;
  let c!: Member;
  let d!: Member;
  let e!: Member;
  let f!: Member;
  let g!: Member;
  let h!: Member;
  let i!: Member;
  let j!: Member;
  let abConversationId: string;
  let efConversationId: string;
  let ghConversationId: string;

  // --- 1. session guards ---------------------------------------------------

  it("guards every conversation endpoint (401 without a session)", async () => {
    for (const res of [
      await http().get("/api/me/conversations"),
      await http().get(`/api/me/conversations/${UNKNOWN_UUID}`),
      await http().get(`/api/me/conversations/${UNKNOWN_UUID}/messages`),
      await http().post(`/api/me/conversations/${UNKNOWN_UUID}/messages`).send({ body: "hi" }),
      await http().post(`/api/me/conversations/${UNKNOWN_UUID}/close`),
      await http().post(`/api/me/conversations/${UNKNOWN_UUID}/restore`),
      await http().get("/api/me/notification-preferences"),
      await http().put("/api/me/notification-preferences").send({ newMessage: true }),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("unauthorized");
    }
  });

  // --- 2. the match opens the conversation automatically ----------------------

  it("A and B match — the conversation opens with the shared-prompt opener", async () => {
    a = await member("a@example.org");
    b = await member("b@example.org");
    await insertRichProfile(a.userId, "woman", ["men"], 1990);
    await insertRichProfile(b.userId, "man", ["women"], 1988);

    const capturedBefore = mail.getCaptured().length;
    abConversationId = await formMatch(a, b);

    const list = conversationListSchema.parse(
      (await withSession(a.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    expect(list.conversations).toHaveLength(1);
    const conversation = list.conversations[0];
    expect(conversation?.id).toBe(abConversationId);
    expect(conversation?.status).toBe("active");
    expect(conversation?.closedAt).toBeNull();
    expect(conversation?.archivedAt).toBeNull();
    // The opener is the deterministic shared declaration — both declared
    // intent "relationship", so that is the prompt (never a score).
    expect(conversation?.prompt).toEqual({
      key: "sharedIntent",
      params: { intent: "relationship" },
    });
    // The counterpart view is the privacy floor — no email, no dealbreakers.
    expect(Object.keys(conversation?.withUser ?? {}).sort()).toEqual(CANDIDATE_VIEW_KEYS);
    expect(conversation?.withUser.userId).toBe(b.userId);
    // Nothing behavioural, private or scored anywhere in the payload.
    assertNoPrivateData(list);

    // B sees the same conversation (with A as the counterpart).
    const bList = conversationListSchema.parse(
      (await withSession(b.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    expect(bList.conversations).toHaveLength(1);
    expect(bList.conversations[0]?.withUser.userId).toBe(a.userId);

    // The wire shape carries no read/online/typing field (spec §4.5).
    expect(Object.keys(conversation ?? {}).sort()).toEqual(CONVERSATION_KEYS);

    // Notifications are opt-in and default OFF — no match email was sent.
    expect(mail.getCaptured().length).toBe(capturedBefore);
  });

  it("a match that predates M4 gets its conversation lazily (ensure-on-read)", async () => {
    c = await member("c@example.org");
    d = await member("d@example.org");
    // Seed the match directly (what a pre-M4 match looks like): no
    // conversation row exists yet.
    const { rows } = await pool.query(
      `INSERT INTO matches (user_low_id, user_high_id)
       VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid)) RETURNING id`,
      [c.userId, d.userId],
    );
    const matchId = rows[0].id as string;

    const list = conversationListSchema.parse(
      (await withSession(c.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    expect(list.conversations).toHaveLength(1);
    expect(list.conversations[0]?.matchId).toBe(matchId);
    // Undeclared members fall back to their account locale (nl) — the
    // prompt still says exactly what is declared, never invented.
    expect(list.conversations[0]?.prompt).toEqual({
      key: "sharedLanguage",
      params: { language: "nl" },
    });

    // Idempotent: a second read opens nothing new.
    const again = conversationListSchema.parse(
      (await withSession(c.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    expect(again.conversations).toHaveLength(1);
    const { rows: count } = await pool.query(
      `SELECT count(*)::int AS n FROM conversations WHERE match_id = $1`,
      [matchId],
    );
    expect(count[0].n).toBe(1);
  });

  // --- 3. messages ------------------------------------------------------------

  it("A and B exchange messages — the thread is theirs and theirs only", async () => {
    const sent = (await withSession(a.cookie)
      .post(`/api/me/conversations/${abConversationId}/messages`)
      .send({ body: "  Hallo B!  " })
      .expect(201)) as unknown as { body: { id: string; body: string; senderId: string } };
    expect(sent.body.body).toBe("Hallo B!"); // trimmed
    expect(sent.body.senderId).toBe(a.userId);
    expect(Object.keys(sent.body).sort()).toEqual(MESSAGE_KEYS);

    await withSession(b.cookie)
      .post(`/api/me/conversations/${abConversationId}/messages`)
      .send({ body: "Hallo A!" })
      .expect(201);

    const thread = messageListSchema.parse(
      (
        await withSession(b.cookie)
          .get(`/api/me/conversations/${abConversationId}/messages`)
          .expect(200)
      ).body,
    ) as MessageList;
    expect(thread.messages.map((m) => m.body)).toEqual(["Hallo B!", "Hallo A!"]); // oldest first
    for (const message of thread.messages) {
      expect(Object.keys(message).sort()).toEqual(MESSAGE_KEYS);
    }
    assertNoPrivateData(thread);
  });

  it("rejects empty and oversized bodies (validation envelope)", async () => {
    const empty = await withSession(a.cookie)
      .post(`/api/me/conversations/${abConversationId}/messages`)
      .send({ body: "   " })
      .expect(400);
    expect(empty.body.code).toBe("validation_failed");
    expect(empty.body.fields?.body).toBeDefined();

    const oversized = await withSession(a.cookie)
      .post(`/api/me/conversations/${abConversationId}/messages`)
      .send({ body: "a".repeat(CONVERSATION_MAX_MESSAGE_LENGTH + 1) })
      .expect(400);
    expect(oversized.body.code).toBe("validation_failed");
  });

  it("an outsider gets the same 404 as a non-existent conversation (no enumeration)", async () => {
    e = await member("e@example.org");
    for (const res of [
      await withSession(e.cookie).get(`/api/me/conversations/${abConversationId}`).expect(404),
      await withSession(e.cookie)
        .get(`/api/me/conversations/${abConversationId}/messages`)
        .expect(404),
      await withSession(e.cookie)
        .post(`/api/me/conversations/${abConversationId}/messages`)
        .send({ body: "hi" })
        .expect(404),
      await withSession(e.cookie).get(`/api/me/conversations/${UNKNOWN_UUID}`).expect(404),
    ]) {
      expect(res.body.code).toBe("not_found");
    }
  });

  // --- 4. the graceful close ----------------------------------------------------

  it("A closes one-tap — neutral for both, and sends are refused afterwards", async () => {
    const closed = conversationSchema.parse(
      (
        await withSession(a.cookie)
          .post(`/api/me/conversations/${abConversationId}/close`)
          .expect(200)
      ).body,
    ) as Conversation;
    expect(closed.status).toBe("closed");
    expect(closed.closedAt).not.toBeNull();
    // The response carries no "who closed" — the same shape for both sides.
    expect(Object.keys(closed).sort()).toEqual(CONVERSATION_KEYS);

    // B's view is identical in shape and content (minus nothing): a closed
    // conversation shows as closed, never as "A closed it".
    const bView = conversationSchema.parse(
      (await withSession(b.cookie).get(`/api/me/conversations/${abConversationId}`).expect(200))
        .body,
    ) as Conversation;
    expect(bView.status).toBe("closed");
    expect(bView.closedAt).toBe(closed.closedAt);

    // Sends are refused — one neutral 409 for closed and archived alike.
    const refused = await withSession(b.cookie)
      .post(`/api/me/conversations/${abConversationId}/messages`)
      .send({ body: "still there?" })
      .expect(409);
    expect(refused.body.code).toBe("conflict");
    // Closing twice is the same 409 — the ending is final.
    await withSession(a.cookie).post(`/api/me/conversations/${abConversationId}/close`).expect(409);
  });

  // --- 5. dormancy archiving + restore + retention purge --------------------------

  it("a dormant conversation archives gently; restore brings it back", async () => {
    // Make the (active) E/F pair dormant: backdate lastActivityAt past the
    // 30-day window. No notification nag — archiving is silent.
    efConversationId = await (async () => {
      f = await member("f@example.org");
      await insertRichProfile(e.userId, "man", ["women"], 1991);
      await insertRichProfile(f.userId, "woman", ["men"], 1989);
      return formMatch(e, f);
    })();

    await pool.query(
      `UPDATE conversations SET last_activity_at = now() - interval '31 days' WHERE id = $1`,
      [efConversationId],
    );
    const archived = await conversations.archiveInactive();
    expect(archived).toEqual({ archived: 1 });

    // Both sides see it archived — and the thread is intact inside.
    const eView = conversationSchema.parse(
      (await withSession(e.cookie).get(`/api/me/conversations/${efConversationId}`).expect(200))
        .body,
    ) as Conversation;
    expect(eView.status).toBe("archived");
    expect(eView.archivedAt).not.toBeNull();

    // Sends are refused while archived (restore first).
    await withSession(e.cookie)
      .post(`/api/me/conversations/${efConversationId}/messages`)
      .send({ body: "hello?" })
      .expect(409);

    // The archive view lists it.
    const archive = conversationListSchema.parse(
      (await withSession(e.cookie).get("/api/me/conversations?status=archived").expect(200)).body,
    ) as ConversationList;
    expect(archive.conversations.map((conversation) => conversation.id)).toContain(
      efConversationId,
    );
    // …and the default list still includes it (closed + archived are not
    // hidden — they are endings and cleanups, not deletions).
    const all = conversationListSchema.parse(
      (await withSession(e.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    expect(all.conversations.map((conversation) => conversation.id)).toContain(efConversationId);

    // Restore: back to active, restorable content.
    const restored = conversationSchema.parse(
      (
        await withSession(e.cookie)
          .post(`/api/me/conversations/${efConversationId}/restore`)
          .expect(200)
      ).body,
    ) as Conversation;
    expect(restored.status).toBe("active");
    expect(restored.archivedAt).toBeNull();
    // Restoring a non-archived conversation is a 409.
    await withSession(e.cookie)
      .post(`/api/me/conversations/${efConversationId}/restore`)
      .expect(409);
  });

  it("archived conversations past the retention window are purged (messages cascade)", async () => {
    // Seed a conversation archived long ago (what the 180-day window means).
    g = await member("g@example.org");
    h = await member("h@example.org");
    ghConversationId = await formMatch(g, h);
    await pool.query(
      `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, 'oude boodschap')`,
      [ghConversationId, g.userId],
    );
    await pool.query(
      `UPDATE conversations SET status = 'archived', archived_at = now() - interval '181 days' WHERE id = $1`,
      [ghConversationId],
    );

    const purged = await conversations.purgeArchived();
    expect(purged).toEqual({ purged: 1 });

    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM conversations WHERE id = $1`,
      [ghConversationId],
    );
    expect(rows[0].n).toBe(0);
    const { rows: messages } = await pool.query(
      `SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1`,
      [ghConversationId],
    );
    expect(messages[0].n).toBe(0); // cascade

    // Fresh conversations (and closed ones) are never purged.
    const again = await conversations.purgeArchived();
    expect(again).toEqual({ purged: 0 });
  });

  // --- 6. notification preferences + opt-in emails --------------------------------

  it("notification preferences default to off and update partially", async () => {
    const initial = notificationPreferencesSchema.parse(
      (await withSession(a.cookie).get("/api/me/notification-preferences").expect(200)).body,
    ) as NotificationPreferences;
    expect(initial).toEqual({ newMatch: false, newMessage: false, quietHoursEnabled: false });

    const updated = notificationPreferencesSchema.parse(
      (
        await withSession(a.cookie)
          .put("/api/me/notification-preferences")
          .send({ newMessage: true })
          .expect(200)
      ).body,
    ) as NotificationPreferences;
    expect(updated).toEqual({ newMatch: false, newMessage: true, quietHoursEnabled: false });

    // A partial update keeps the other field.
    const kept = notificationPreferencesSchema.parse(
      (
        await withSession(a.cookie)
          .put("/api/me/notification-preferences")
          .send({ newMatch: true })
          .expect(200)
      ).body,
    ) as NotificationPreferences;
    expect(kept).toEqual({ newMatch: true, newMessage: true, quietHoursEnabled: false });

    // Quiet hours (P6-8): its own partial toggle — the event opt-ins stay.
    const quiet = notificationPreferencesSchema.parse(
      (
        await withSession(a.cookie)
          .put("/api/me/notification-preferences")
          .send({ quietHoursEnabled: true })
          .expect(200)
      ).body,
    ) as NotificationPreferences;
    expect(quiet).toEqual({ newMatch: true, newMessage: true, quietHoursEnabled: true });

    // Garbage is rejected.
    await withSession(a.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: "yes" })
      .expect(400);
  });

  it("quiet hours never hold the magic link — auth/security mail is delivered immediately (P6-8)", async () => {
    // Structurally the bypass is total: only the two opt-in courtesy
    // events consult the window (conversations.service), while magic
    // links go straight through MailService. This test proves it end to
    // end with quiet hours ON for the member — it actively proves the
    // bypass whenever it runs inside 22:00–08:00 Brussels, and proves no
    // regression at any other hour.
    const email = "quietbypass@example.org";
    const bypass = await member(email);
    await withSession(bypass.cookie)
      .put("/api/me/notification-preferences")
      .send({ quietHoursEnabled: true, newMatch: true })
      .expect(200);

    const before = mail.getCaptured().length;
    await request(app.getHttpServer())
      .post("/api/auth/magic-link")
      .send({ email, locale: "nl" })
      .expect(202);
    // Delivered immediately — quiet hours hold nothing outside their two
    // courtesy event types.
    expect(mail.getCaptured()).toHaveLength(before + 1);
  });

  it("a new match emails both members only when they opted in (default off)", async () => {
    // E/F matched earlier with preferences at their default (off): the
    // archive test above formed that match — assert no match email exists
    // for it anywhere in the captured mail.
    const matchEmails = mail
      .getCaptured()
      .filter((email) => email.subject.includes("match") || email.subject.includes("Match"));
    expect(matchEmails).toHaveLength(0);

    // Now opt both in and form a fresh match: each gets exactly one email,
    // localized, linking to the conversations page — never a message body.
    i = await member("i@example.org");
    j = await member("j@example.org");
    await insertRichProfile(i.userId, "man", ["women"], 1992);
    await insertRichProfile(j.userId, "woman", ["men"], 1990);
    await withSession(i.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(j.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true, newMessage: true })
      .expect(200);

    const capturedBefore = mail.getCaptured().length;
    await formMatch(i, j);

    const fresh = mail.getCaptured().slice(capturedBefore);
    expect(fresh).toHaveLength(2); // one per member — both opted in
    for (const email of fresh) {
      expect(email.subject).toBe("Je hebt een match"); // locale nl (default)
      expect(email.text).toContain("/nl/conversations");
      // No content preview — the email never quotes anything.
      expect(email.text).not.toContain("Hallo");
    }
    const recipients = fresh.map((email) => email.to).sort();
    expect(recipients).toEqual(["i@example.org", "j@example.org"]);
  });

  it("a new message emails the recipient only when they opted in", async () => {
    // i/j are matched; j has newMessage on, i has it off.
    const capturedBefore = mail.getCaptured().length;
    const list = conversationListSchema.parse(
      (await withSession(i.cookie).get("/api/me/conversations").expect(200)).body,
    ) as ConversationList;
    const conversationId = list.conversations[0]?.id as string;

    await withSession(i.cookie)
      .post(`/api/me/conversations/${conversationId}/messages`)
      .send({ body: "Geheim bericht — niemand mag dit lezen" })
      .expect(201);

    const fresh = mail.getCaptured().slice(capturedBefore);
    expect(fresh).toHaveLength(1); // only j (opted in); i sent it
    expect(fresh[0]?.to).toBe("j@example.org");
    expect(fresh[0]?.subject).toBe("Nieuw bericht");
    expect(fresh[0]?.text).toContain(`/nl/conversations/${conversationId}`);
    // The body never rides along in the email.
    expect(fresh[0]?.text).not.toContain("Geheim bericht");
    expect(fresh[0]?.html).not.toContain("Geheim bericht");
  });

  it("the opt-in is per event type — newMessage does not enable match emails", async () => {
    // k/l: only newMessage on. Their match must email nobody.
    const k = await member("k@example.org");
    const l = await member("l@example.org");
    await insertRichProfile(k.userId, "woman", ["men"], 1987);
    await insertRichProfile(l.userId, "man", ["women"], 1993);
    await withSession(k.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMessage: true })
      .expect(200);

    const capturedBefore = mail.getCaptured().length;
    await formMatch(k, l);
    expect(mail.getCaptured().length).toBe(capturedBefore);
  });
});
