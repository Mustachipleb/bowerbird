import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { describe, expect, it, jest, beforeEach, afterEach } from "@jest/globals";

import { MAX_PUSH_SUBSCRIPTIONS_PER_USER, PUSH_TTL_SECONDS } from "@bowerbird/contracts";

import { type Database } from "../db/db.module.js";
import { notificationPreferences, pushSubscriptions } from "../db/schema.js";
import type { Env } from "../config/env.js";
import type { PushTransport } from "./push-transport.js";

import { PushService } from "./push.service.js";

/**
 * PushService unit tests (M6, TODO P4-2) — the privacy and fail-safe
 * invariants that don't need a database:
 * - VAPID unset → the service is inert (no key, no sends, no errors);
 * - the per-event opt-in gate is re-checked before every send;
 * - expired subscriptions (404/410) are dropped, other failures kept;
 * - failures never throw (a match/message never fails on push).
 *
 * The transport is injected (the same seam PushModule binds), so no
 * network is possible from these tests. Delivery against real Postgres —
 * endpoint lifecycle, caps, the full conversation flow — is covered by
 * test/integration/push.integration-spec.ts.
 */

/** The fixed test keypair (same fixture as test/setup-test-env.ts). */
const TEST_VAPID = {
  VAPID_SUBJECT: "mailto:test@bowerbird.test",
  VAPID_PUBLIC_KEY:
    "BJ48oYXO6HCVYKaGZCarZhGMnSOcytw7D1OIlGKaXjcXbAPu7_s-Tc0p5psCpVopw3TcB9n566VI5Vo6KiwNFNc",
  VAPID_PRIVATE_KEY: "tGRfMdGoDOhtz5gx6O1N-3Heus0WTYJpbXQ55Tljnuo",
} as const;

interface PushRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * A fake Drizzle database: `select` chains are thenable and answer from a
 * per-table script (the service's call order per operation is fixed),
 * `insert`/`delete` record their arguments. Enough to pin the service's
 * decisions without a database.
 */
function makeDb(
  options: {
    prefs?: unknown[];
    pushSelects?: unknown[][];
  } = {},
) {
  const inserts: Array<{ values: Record<string, unknown>; onConflict: unknown }> = [];
  const deletes: Array<{ table: unknown; where: unknown }> = [];
  let pushSelectIndex = 0;

  const selectChain = (rows: unknown[]) => {
    const chain: Record<string, unknown> = {
      where: () => chain,
      limit: () => chain,
      orderBy: () => chain,
      then: (resolve: (value: unknown) => void) => resolve(rows),
    };
    return chain;
  };

  const db = {
    select: (_fields?: unknown) => ({
      from: (table: unknown) => {
        if (table === notificationPreferences) {
          return selectChain(options.prefs ?? []);
        }
        if (table === pushSubscriptions) {
          const rows = options.pushSelects?.[pushSelectIndex] ?? [];
          pushSelectIndex += 1;
          return selectChain(rows);
        }
        return selectChain([]);
      },
    }),
    insert: (_table: unknown) => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoUpdate: (onConflict: unknown) => {
          inserts.push({ values, onConflict });
          return Promise.resolve();
        },
      }),
    }),
    delete: (table: unknown) => ({
      where: (where: unknown) => {
        deletes.push({ table, where });
        return Promise.resolve();
      },
    }),
  };

  return { db: db as unknown as Database, inserts, deletes };
}

/** A fake transport: records sends, answers with a queued result/error. */
function makeTransport(options: { sendError?: unknown } = {}) {
  const sends: Array<{
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
    payload: string;
    options: { TTL?: number };
  }> = [];
  const vapid: Array<[string, string, string]> = [];
  const transport: PushTransport = {
    setVapidDetails: (subject, publicKey, privateKey) => {
      vapid.push([subject, publicKey, privateKey]);
    },
    sendNotification: async (subscription, payload, sendOptions) => {
      sends.push({
        subscription: subscription as { endpoint: string; keys: { p256dh: string; auth: string } },
        payload,
        options: sendOptions as { TTL?: number },
      });
      if (options.sendError !== undefined) {
        throw options.sendError;
      }
      return { statusCode: 201, headers: {}, body: "" };
    },
  };
  return { transport, sends, vapid };
}

function makeConfig(values: Record<string, string> = {}): ConfigService<Env, true> {
  const config = new ConfigService<Env, true>(values);
  // Deterministic: never fall back to the surrounding process environment
  // (the setter is public at runtime, private in the type defs).
  (config as unknown as { skipProcessEnv: boolean }).skipProcessEnv = true;
  return config;
}

function pushRow(id: string): PushRow {
  return {
    id,
    endpoint: `https://push.example.org/send/${id}`,
    p256dh: `p256dh-${id}`,
    auth: `auth-${id}`,
  };
}

describe("PushService", () => {
  let logSpy: jest.SpiedFunction<typeof Logger.prototype.log>;
  let warnSpy: jest.SpiedFunction<typeof Logger.prototype.warn>;
  let errorSpy: jest.SpiedFunction<typeof Logger.prototype.error>;

  beforeEach(() => {
    // Keep Nest's console logger out of the test output (the service logs
    // its disabled state and send failures by design).
    logSpy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // --- fail-safe VAPID -----------------------------------------------------

  it("is inert without the full VAPID trio (no key, no sends)", async () => {
    const { db } = makeDb();
    const { transport, sends, vapid } = makeTransport();
    const service = new PushService(db, makeConfig(), transport);
    expect(service.isEnabled).toBe(false);
    expect(service.getPublicKey()).toBeNull();
    // notify is a no-op — it never even touches the database.
    await expect(
      service.notify({ userId: "u1", kind: "newMessage", url: "https://app/x", locale: "en" }),
    ).resolves.toBeUndefined();
    expect(sends).toHaveLength(0);
    expect(vapid).toHaveLength(0);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("web push disabled"));
  });

  it("reports the public key and configures VAPID when all three are set", () => {
    const { db } = makeDb();
    const { transport, vapid } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    expect(service.isEnabled).toBe(true);
    expect(service.getPublicKey()).toBe(TEST_VAPID.VAPID_PUBLIC_KEY);
    expect(vapid).toEqual([
      [TEST_VAPID.VAPID_SUBJECT, TEST_VAPID.VAPID_PUBLIC_KEY, TEST_VAPID.VAPID_PRIVATE_KEY],
    ]);
  });

  // --- subscriptions -------------------------------------------------------

  it("stores a new subscription (upsert on the endpoint)", async () => {
    const { db, inserts } = makeDb({ pushSelects: [[]] }); // no existing row
    const { transport } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.subscribe("user-1", {
      endpoint: "https://push.example.org/send/abc",
      keys: { p256dh: "pk", auth: "auth" },
    });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.values).toMatchObject({
      userId: "user-1",
      endpoint: "https://push.example.org/send/abc",
      p256dh: "pk",
      auth: "auth",
    });
  });

  it("refreshing an existing endpoint skips the per-user cap", async () => {
    // One select (the endpoint lookup finds the row) → no count, no 409.
    const { db, inserts } = makeDb({ pushSelects: [[{ id: "existing" }]] });
    const { transport } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await expect(
      service.subscribe("user-1", {
        endpoint: "https://push.example.org/send/abc",
        keys: { p256dh: "pk2", auth: "auth2" },
      }),
    ).resolves.toBeUndefined();
    expect(inserts).toHaveLength(1);
  });

  it("refuses beyond the per-user cap (409 conflict)", async () => {
    const atCap = Array.from({ length: MAX_PUSH_SUBSCRIPTIONS_PER_USER }, (_, i) => ({
      id: `sub-${String(i)}`,
    }));
    const { db, inserts } = makeDb({ pushSelects: [[], atCap] }); // no existing endpoint, count at cap
    const { transport } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    const error: unknown = await service
      .subscribe("user-1", {
        endpoint: "https://push.example.org/send/flood",
        keys: { p256dh: "pk", auth: "auth" },
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as { getStatus?: () => number }).getStatus?.()).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it("lists only endpoint + createdAt (keys never leave the server)", async () => {
    const createdAt = new Date("2026-12-27T10:00:00.000Z");
    const { db } = makeDb({
      pushSelects: [[{ endpoint: "https://push.example.org/send/a", createdAt }]],
    });
    const { transport } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    const list = await service.listSubscriptions("user-1");
    expect(list).toEqual([
      { endpoint: "https://push.example.org/send/a", createdAt: createdAt.toISOString() },
    ]);
  });

  it("unsubscribing deletes the row (idempotent)", async () => {
    const { db, deletes } = makeDb();
    const { transport } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.unsubscribe("user-1", "https://push.example.org/send/a");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.table).toBe(pushSubscriptions);
  });

  // --- delivery ------------------------------------------------------------

  it("sends nothing when the member has no preferences row (default off)", async () => {
    const { db } = makeDb();
    const { transport, sends } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.notify({ userId: "u1", kind: "newMatch", url: "https://app/x", locale: "nl" });
    expect(sends).toHaveLength(0);
  });

  it("gates each kind on its OWN preference (newMessage ≠ newMatch)", async () => {
    const { db } = makeDb({
      prefs: [{ newMatch: true, newMessage: false, quietHoursEnabled: false }],
      // If the gate were crossed, the subscription select would run — it must not.
      pushSelects: [[pushRow("a")]],
    });
    const { transport, sends } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.notify({ userId: "u1", kind: "newMessage", url: "https://app/x", locale: "en" });
    expect(sends).toHaveLength(0);
  });

  it("sends the neutral payload with the contract TTL when opted in", async () => {
    const row = pushRow("a");
    const { db } = makeDb({
      prefs: [{ newMatch: false, newMessage: true, quietHoursEnabled: false }],
      pushSelects: [[row]],
    });
    const { transport, sends } = makeTransport();
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.notify({
      userId: "u1",
      kind: "newMessage",
      url: "https://app.example.org/en/conversations/c1",
      locale: "en",
    });
    expect(sends).toHaveLength(1);
    const send = sends[0];
    expect(send?.subscription).toEqual({
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    });
    // Exactly the neutral three-field payload — nothing derived, no content.
    expect(JSON.parse(send?.payload ?? "{}")).toEqual({
      title: "Bowerbird",
      body: "You have a new message.",
      url: "https://app.example.org/en/conversations/c1",
    });
    expect(send?.options).toEqual({ TTL: PUSH_TTL_SECONDS });
  });

  it("drops subscriptions the push service reports as gone (404/410)", async () => {
    const gone = Object.assign(new Error("subscription not found"), { statusCode: 410 });
    const row = pushRow("a");
    const { db, deletes } = makeDb({
      prefs: [{ newMatch: true, newMessage: true, quietHoursEnabled: false }],
      pushSelects: [[row]],
    });
    const { transport } = makeTransport({ sendError: gone });
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await service.notify({ userId: "u1", kind: "newMatch", url: "https://app/x", locale: "nl" });
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.table).toBe(pushSubscriptions);
  });

  it("keeps subscriptions on other failures and never throws", async () => {
    const { db, deletes } = makeDb({
      prefs: [{ newMatch: true, newMessage: true, quietHoursEnabled: false }],
      pushSelects: [[pushRow("a")]],
    });
    const { transport } = makeTransport({ sendError: new Error("push service unreachable") });
    const service = new PushService(db, makeConfig({ ...TEST_VAPID }), transport);
    await expect(
      service.notify({ userId: "u1", kind: "newMatch", url: "https://app/x", locale: "nl" }),
    ).resolves.toBeUndefined();
    expect(deletes).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalled();
  });

  it("swallows database failures (a notification never breaks the event)", async () => {
    const brokenDb = {
      select: () => {
        throw new Error("db down");
      },
    } as unknown as Database;
    const { transport, sends } = makeTransport();
    const service = new PushService(brokenDb, makeConfig({ ...TEST_VAPID }), transport);
    await expect(
      service.notify({ userId: "u1", kind: "newMatch", url: "https://app/x", locale: "nl" }),
    ).resolves.toBeUndefined();
    expect(sends).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalled();
  });
});
