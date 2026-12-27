import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import {
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  PUSH_TTL_SECONDS,
  pushSubscriptionListSchema,
  vapidPublicKeySchema,
  type PushSubscriptionList,
  type VapidPublicKey,
} from "@bowerbird/contracts";
import { PUSH_TRANSPORT, type PushTransport } from "../../src/push/push-transport.js";
import { prepareDatabase, testPool } from "../helpers/db.js";

/**
 * M6 web-push integration tests (TODO P4-2) — the full subscription
 * lifecycle and the delivery path over real HTTP against a real Postgres
 * (full app stack). The only thing that is NOT real is the push service:
 * the transport seam (PUSH_TRANSPORT) is replaced by a recording fake, so
 * no network is ever touched and the delivered payloads can be asserted
 * exactly.
 *
 * Covers: session guards + the public VAPID key endpoint, the subscribe /
 * list / unsubscribe round-trip (keys NEVER come back), endpoint
 * refresh, the per-user cap, validation envelopes, and the delivery
 * invariants that matter for privacy:
 * - a member without the event preference gets NOTHING even with a stored
 *   subscription (opt-in is re-checked server-side);
 * - the payload is exactly the neutral {title, body, url} with the
 *   contract TTL — no content, no names;
 * - 404/410 deletes the subscription row, other failures keep it.
 */

interface Member {
  userId: string;
  cookie: string;
}

interface RecordedSend {
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
  payload: string;
  options: { TTL?: number };
}

const TEST_VAPID = {
  VAPID_SUBJECT: "mailto:test@bowerbird.test",
  VAPID_PUBLIC_KEY:
    "BJ48oYXO6HCVYKaGZCarZhGMnSOcytw7D1OIlGKaXjcXbAPu7_s-Tc0p5psCpVopw3TcB9n566VI5Vo6KiwNFNc",
  VAPID_PRIVATE_KEY: "tGRfMdGoDOhtz5gx6O1N-3Heus0WTYJpbXQ55Tljnuo",
} as const;

describe("Web push: subscriptions + delivery (integration)", () => {
  let app: INestApplication;
  let pool: Pool;

  // The recording transport (injected over the real one in beforeAll).
  const sends: RecordedSend[] = [];
  const vapidCalls: Array<[string, string, string]> = [];
  let sendError: unknown; // set per-test to simulate push-service failures

  beforeAll(async () => {
    // Env (MAIL_MODE=memory, VAPID test keys, JOBS_ENABLED=false, …) is
    // fixed by test/setup-test-env.ts before this file's imports.
    await prepareDatabase();
    const fakeTransport: PushTransport = {
      setVapidDetails: (subject, publicKey, privateKey) => {
        vapidCalls.push([subject, publicKey, privateKey]);
      },
      sendNotification: async (subscription, payload, options) => {
        sends.push({
          subscription: subscription as RecordedSend["subscription"],
          payload,
          options: options as RecordedSend["options"],
        });
        if (sendError !== undefined) throw sendError;
        return { statusCode: 201, headers: {}, body: "" };
      },
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PUSH_TRANSPORT)
      .useValue(fakeTransport)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
  });

  afterAll(async () => {
    await pool?.end();
    await app?.close();
  });

  beforeEach(() => {
    sends.length = 0;
    sendError = undefined;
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

  /** A rich, mutually eligible declaration set (same shape as the M4 suite). */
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
    del: (url: string) => http().delete(url).set("Cookie", cookie),
  });

  /** A browser-shaped subscription request (fake keys, real URL shape). */
  function subscriptionRequest(endpoint: string) {
    return {
      endpoint,
      keys: {
        p256dh: `BP-test-p256dh-for-${endpoint.slice(-8)}`,
        auth: `test-auth-${endpoint.slice(-8)}`,
      },
    };
  }

  async function countSubscriptions(userId: string): Promise<number> {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE user_id = $1`,
      [userId],
    );
    return rows[0].n as number;
  }

  /** Form a match over HTTP (same flow as the M4 suite). */
  async function formMatch(x: Member, y: Member): Promise<string> {
    await withSession(x.cookie).get("/api/me/introductions/today").expect(200);
    await withSession(y.cookie).get("/api/me/introductions/today").expect(200);
    await withSession(x.cookie).post("/api/me/interests").send({ toUserId: y.userId }).expect(201);
    await withSession(y.cookie).post("/api/me/interests").send({ toUserId: x.userId }).expect(201);
    const list = (await withSession(x.cookie).get("/api/me/conversations").expect(200)).body;
    const conversationId = list.conversations?.[0]?.id as string | undefined;
    expect(conversationId).toBeDefined();
    return conversationId as string;
  }

  // --- 1. guards + the public key ---------------------------------------------

  it("guards every subscription endpoint (401 without a session)", async () => {
    for (const res of [
      await http()
        .post("/api/me/push-subscriptions")
        .send(subscriptionRequest("https://push.example.org/send/x")),
      await http().get("/api/me/push-subscriptions"),
      await http()
        .delete("/api/me/push-subscriptions")
        .send({ endpoint: "https://push.example.org/send/x" }),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("unauthorized");
    }
  });

  it("serves the VAPID public key publicly (configured in the test env)", async () => {
    const res = await http().get("/api/push/public-key").expect(200);
    const parsed = vapidPublicKeySchema.parse(res.body) as VapidPublicKey;
    expect(parsed.publicKey).toBe(TEST_VAPID.VAPID_PUBLIC_KEY);
    // The service configured the transport with the full trio at boot.
    expect(vapidCalls).toEqual([
      [TEST_VAPID.VAPID_SUBJECT, TEST_VAPID.VAPID_PUBLIC_KEY, TEST_VAPID.VAPID_PRIVATE_KEY],
    ]);
  });

  // --- 2. the subscription round-trip ------------------------------------------

  it("subscribes, lists (keys stripped) and unsubscribes", async () => {
    const alice = await member("alice-push@example.org");
    const endpoint = "https://push.example.org/send/alice-1";

    const created = await withSession(alice.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest(endpoint))
      .expect(201);
    expect(created.body).toEqual({ accepted: true });
    expect(await countSubscriptions(alice.userId)).toBe(1);

    const list = pushSubscriptionListSchema.parse(
      (await withSession(alice.cookie).get("/api/me/push-subscriptions").expect(200)).body,
    ) as PushSubscriptionList;
    expect(list).toHaveLength(1);
    // The view carries endpoint + createdAt — the subscription keys (the
    // `auth` secret included) never cross the wire back.
    expect(Object.keys(list[0] as object).sort()).toEqual(["createdAt", "endpoint"]);
    expect(list[0]?.endpoint).toBe(endpoint);

    await withSession(alice.cookie)
      .del("/api/me/push-subscriptions")
      .send({ endpoint })
      .expect(204);
    expect(await countSubscriptions(alice.userId)).toBe(0);

    // Unsubscribing an unknown endpoint is fine (idempotent).
    await withSession(alice.cookie)
      .del("/api/me/push-subscriptions")
      .send({ endpoint })
      .expect(204);
  });

  it("refreshing the same endpoint updates the keys instead of duplicating", async () => {
    const bob = await member("bob-push@example.org");
    const endpoint = "https://push.example.org/send/bob-1";
    await withSession(bob.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest(endpoint))
      .expect(201);
    const refreshed = subscriptionRequest(endpoint);
    refreshed.keys = { p256dh: "rotated-p256dh", auth: "rotated-auth" };
    await withSession(bob.cookie).post("/api/me/push-subscriptions").send(refreshed).expect(201);

    expect(await countSubscriptions(bob.userId)).toBe(1);
    const { rows } = await pool.query(
      `SELECT p256dh, auth FROM push_subscriptions WHERE endpoint = $1`,
      [endpoint],
    );
    expect(rows[0]).toEqual({ p256dh: "rotated-p256dh", auth: "rotated-auth" });
  });

  it("refuses beyond the per-user cap (409 conflict)", async () => {
    const carol = await member("carol-push@example.org");
    // Seed exactly at the cap (direct rows — the HTTP path is what we test).
    for (let i = 0; i < MAX_PUSH_SUBSCRIPTIONS_PER_USER; i += 1) {
      await pool.query(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)`,
        [carol.userId, `https://push.example.org/send/cap-${String(i)}`, "pk", "auth"],
      );
    }
    const res = await withSession(carol.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/one-too-many"))
      .expect(409);
    expect(res.body.code).toBe("conflict");
  });

  it("rejects malformed subscription requests (validation envelope)", async () => {
    const dave = await member("dave-push@example.org");
    await withSession(dave.cookie)
      .post("/api/me/push-subscriptions")
      .send({ endpoint: "not-a-url", keys: { p256dh: "pk", auth: "auth" } })
      .expect(400);
    await withSession(dave.cookie)
      .post("/api/me/push-subscriptions")
      .send({ endpoint: "https://push.example.org/send/dave" })
      .expect(400);
    expect(await countSubscriptions(dave.userId)).toBe(0);
  });

  // --- 3. delivery: the opt-in gate and the neutral payload ---------------------

  it("delivers a neutral push on a new match — only to the member who opted in", async () => {
    const erin = await member("erin-push@example.org"); // opted in + subscribed
    const frank = await member("frank-push@example.org"); // subscribed, NOT opted in
    await insertRichProfile(erin.userId, "woman", ["men"], 1990);
    await insertRichProfile(frank.userId, "man", ["women"], 1988);
    await withSession(erin.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(erin.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/erin"))
      .expect(201);
    await withSession(frank.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/frank"))
      .expect(201);

    await formMatch(erin, frank);

    // Frank has a subscription but the preference is OFF → nothing for him.
    expect(sends).toHaveLength(1);
    const send = sends[0] as RecordedSend;
    expect(send.subscription.endpoint).toBe("https://push.example.org/send/erin");
    // Exactly the neutral three-field payload — no content, no names.
    expect(JSON.parse(send.payload)).toEqual({
      title: "Bowerbird",
      body: "Je hebt een nieuwe match.", // locale nl (default)
      url: expect.stringContaining("/nl/conversations"),
    });
    // The contract TTL — one day of retention, no engineered persistence.
    expect(send.options).toEqual({ TTL: PUSH_TTL_SECONDS });
  });

  it("delivers a neutral push on a new message — recipient only, never the sender", async () => {
    // Same pair as the test above (now matched); opt the recipient in.
    const erin = await member("erin2-push@example.org");
    const grace = await member("grace-push@example.org");
    await insertRichProfile(erin.userId, "woman", ["men"], 1991);
    await insertRichProfile(grace.userId, "man", ["women"], 1989);
    await withSession(erin.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMessage: true })
      .expect(200);
    await withSession(erin.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/erin2"))
      .expect(201);
    await withSession(grace.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/grace"))
      .expect(201);

    const conversationId = await formMatch(erin, grace);
    // Grace sends; only Erin (recipient, opted in) is notified.
    await withSession(grace.cookie)
      .post(`/api/me/conversations/${conversationId}/messages`)
      .send({ body: "Hallo! Leuk om te kennismaken." })
      .expect(201);

    expect(sends).toHaveLength(1);
    const send = sends[0] as RecordedSend;
    expect(send.subscription.endpoint).toBe("https://push.example.org/send/erin2");
    expect(JSON.parse(send.payload)).toEqual({
      title: "Bowerbird",
      body: "Je hebt een nieuw bericht.",
      url: expect.stringContaining(`/nl/conversations/${conversationId}`),
    });
    // The message body never appears anywhere in the push.
    expect(send.payload).not.toContain("Hallo");
    expect(send.payload).not.toContain("kennismaken");
  });

  // --- 4. failure handling --------------------------------------------------------

  it("deletes subscriptions the push service reports as gone (410)", async () => {
    sendError = Object.assign(new Error("subscription not found"), { statusCode: 410 });
    const harry = await member("harry-push@example.org");
    const irene = await member("irene-push@example.org");
    await insertRichProfile(harry.userId, "man", ["women"], 1987);
    await insertRichProfile(irene.userId, "woman", ["men"], 1993);
    await withSession(harry.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(irene.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(harry.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/harry"))
      .expect(201);
    await withSession(irene.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/irene"))
      .expect(201);

    await formMatch(harry, irene);

    expect(sends).toHaveLength(2); // both attempted …
    // … and both dropped on sight — the browser re-subscribes on next opt-in.
    expect(await countSubscriptions(harry.userId)).toBe(0);
    expect(await countSubscriptions(irene.userId)).toBe(0);
  });

  it("keeps subscriptions on other failures (a notification never breaks the event)", async () => {
    sendError = new Error("push service unreachable");
    const jack = await member("jack-push@example.org");
    const kim = await member("kim-push@example.org");
    await insertRichProfile(jack.userId, "man", ["women"], 1992);
    await insertRichProfile(kim.userId, "woman", ["men"], 1990);
    await withSession(jack.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(kim.cookie)
      .put("/api/me/notification-preferences")
      .send({ newMatch: true })
      .expect(200);
    await withSession(jack.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/jack"))
      .expect(201);
    await withSession(kim.cookie)
      .post("/api/me/push-subscriptions")
      .send(subscriptionRequest("https://push.example.org/send/kim"))
      .expect(201);

    // The match itself succeeds despite the push failures.
    await formMatch(jack, kim);

    expect(sends).toHaveLength(2);
    expect(await countSubscriptions(jack.userId)).toBe(1);
    expect(await countSubscriptions(kim.userId)).toBe(1);
  });
});
