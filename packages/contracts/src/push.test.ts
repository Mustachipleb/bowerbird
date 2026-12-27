import { describe, expect, it } from "vitest";

import {
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  PUSH_KINDS,
  PUSH_TTL_SECONDS,
  pushKindSchema,
  pushSubscriptionListSchema,
  pushSubscriptionRequestSchema,
  pushSubscriptionViewSchema,
  pushUnsubscribeRequestSchema,
  vapidPublicKeySchema,
} from "./push.js";

const ENDPOINT = "https://push.example.org/send/mp0_abc-def";

describe("push kinds (the only events that exist, TODO P4-2)", () => {
  it("has exactly the two opt-in event kinds — no 'liked you', no re-engagement", () => {
    expect(PUSH_KINDS).toEqual(["newMatch", "newMessage"]);
    for (const kind of PUSH_KINDS) {
      expect(pushKindSchema.parse(kind)).toBe(kind);
    }
    expect(pushKindSchema.safeParse("someoneLikedYou").success).toBe(false);
    expect(pushKindSchema.safeParse("reminder").success).toBe(false);
  });

  it("documents the TTL and the per-member subscription cap", () => {
    expect(PUSH_TTL_SECONDS).toBe(86_400);
    expect(MAX_PUSH_SUBSCRIPTIONS_PER_USER).toBe(20);
  });
});

describe("pushSubscriptionRequestSchema", () => {
  it("parses an endpoint + keys pair", () => {
    const parsed = pushSubscriptionRequestSchema.parse({
      endpoint: ENDPOINT,
      keys: { p256dh: "BBoy9Q...", auth: "t3mP..." },
    });
    expect(parsed.endpoint).toBe(ENDPOINT);
  });

  it("rejects a non-URL endpoint or empty keys", () => {
    expect(
      pushSubscriptionRequestSchema.safeParse({
        endpoint: "not a url",
        keys: { p256dh: "a", auth: "b" },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionRequestSchema.safeParse({
        endpoint: ENDPOINT,
        keys: { p256dh: "", auth: "b" },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionRequestSchema.safeParse({ endpoint: ENDPOINT, keys: { p256dh: "a" } })
        .success,
    ).toBe(false);
  });
});

describe("pushSubscriptionViewSchema (the privacy floor)", () => {
  it("carries endpoint + createdAt and nothing else — keys never come back", () => {
    const view = pushSubscriptionViewSchema.parse({
      endpoint: ENDPOINT,
      createdAt: "2026-12-27T10:00:00.000Z",
      keys: { p256dh: "secret-ish", auth: "secret" },
      userId: "11111111-1111-4111-8111-111111111111",
    });
    expect(Object.keys(view).sort()).toEqual(["createdAt", "endpoint"]);
    expect(view.endpoint).toBe(ENDPOINT);
  });

  it("rejects a malformed timestamp", () => {
    expect(
      pushSubscriptionViewSchema.safeParse({ endpoint: ENDPOINT, createdAt: "yesterday" }).success,
    ).toBe(false);
  });

  it("the list shape is an array of the same view", () => {
    expect(
      pushSubscriptionListSchema.parse([
        { endpoint: ENDPOINT, createdAt: "2026-12-27T10:00:00.000Z" },
      ]),
    ).toHaveLength(1);
  });
});

describe("pushUnsubscribeRequestSchema", () => {
  it("requires a URL endpoint", () => {
    expect(pushUnsubscribeRequestSchema.parse({ endpoint: ENDPOINT }).endpoint).toBe(ENDPOINT);
    expect(pushUnsubscribeRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("vapidPublicKeySchema", () => {
  it("carries the public key, or null when the operator has not configured VAPID", () => {
    expect(vapidPublicKeySchema.parse({ publicKey: "BBoy9Q..." }).publicKey).toBe("BBoy9Q...");
    expect(vapidPublicKeySchema.parse({ publicKey: null }).publicKey).toBe(null);
    expect(vapidPublicKeySchema.safeParse({}).success).toBe(false);
  });
});
