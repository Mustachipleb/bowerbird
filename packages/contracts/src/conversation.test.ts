import { describe, expect, it } from "vitest";

import {
  CONVERSATION_ARCHIVE_AFTER_DAYS,
  CONVERSATION_MAX_MESSAGE_LENGTH,
  CONVERSATION_RETENTION_DAYS,
  SHARED_PROMPT_KEYS,
  conversationListQuerySchema,
  conversationListSchema,
  conversationSchema,
  conversationStatusFilterSchema,
  conversationStatusSchema,
  messageListSchema,
  messageSchema,
  defaultNotificationPreferences,
  notificationPreferencesSchema,
  sendMessageRequestSchema,
  sharedPromptSchema,
  updateNotificationPreferencesRequestSchema,
} from "./conversation.js";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MATCH = "33333333-3333-4333-8333-333333333333";
const CONVERSATION = "44444444-4444-4444-8444-444444444444";
const MESSAGE = "55555555-5555-4555-8555-555555555555";
const WHEN = "2026-12-27T10:00:00.000Z";

const WITH_USER = {
  userId: OTHER,
  gender: "man",
  pronouns: "he/him",
  birthYear: 1990,
  city: "Antwerpen",
  bio: null,
  languages: ["nl", "fr"],
  photoIds: [],
};

describe("retention constants (published schedule, TODO P2)", () => {
  it("documents the archive/retention windows and the message cap", () => {
    expect(CONVERSATION_ARCHIVE_AFTER_DAYS).toBe(30);
    expect(CONVERSATION_RETENTION_DAYS).toBe(180);
    expect(CONVERSATION_MAX_MESSAGE_LENGTH).toBe(2000);
  });
});

describe("sharedPromptSchema (the opener scaffold, spec §4.5)", () => {
  it("parses each stable key with its primitive params", () => {
    expect(
      sharedPromptSchema.parse({ key: "sharedIntent", params: { intent: "relationship" } }),
    ).toEqual({ key: "sharedIntent", params: { intent: "relationship" } });
    expect(
      sharedPromptSchema.parse({
        key: "sharedValues",
        params: { values: ["honesty", "kindness"] },
      }).key,
    ).toBe("sharedValues");
    expect(sharedPromptSchema.parse({ key: "sharedLanguage", params: { language: "nl" } })).toEqual(
      { key: "sharedLanguage", params: { language: "nl" } },
    );
  });

  it("only accepts the documented keys — no scores or bands can ride along", () => {
    expect(SHARED_PROMPT_KEYS).toEqual(["sharedIntent", "sharedValues", "sharedLanguage"]);
    expect(sharedPromptSchema.safeParse({ key: "compatibilityScore", params: {} }).success).toBe(
      false,
    );
  });

  it("has no params object requirement — a bare key is valid", () => {
    expect(sharedPromptSchema.parse({ key: "sharedLanguage" })).toEqual({
      key: "sharedLanguage",
    });
  });
});

describe("conversationSchema", () => {
  const base = {
    id: CONVERSATION,
    matchId: MATCH,
    status: "active",
    openedAt: WHEN,
    closedAt: null,
    archivedAt: null,
    lastActivityAt: WHEN,
    prompt: { key: "sharedValues", params: { values: ["nature"] } },
    withUser: WITH_USER,
  };

  it("parses a full conversation", () => {
    expect(conversationSchema.parse(base)).toEqual(base);
  });

  it("allows a null prompt — nothing declared in common is a valid state", () => {
    expect(conversationSchema.parse({ ...base, prompt: null }).prompt).toBeNull();
  });

  it("carries every lifecycle status", () => {
    for (const status of ["active", "closed", "archived"] as const) {
      expect(conversationStatusSchema.parse(status)).toBe(status);
    }
    expect(conversationStatusSchema.safeParse("blocked").success).toBe(false);
  });

  it("has no read-receipt, online or unread fields — the wire shape cannot carry them", () => {
    // Zod strips unknown keys, so even a buggy service cannot leak presence
    // data through this shape (spec §4.5).
    const parsed = conversationSchema.parse({
      ...base,
      unreadCount: 3,
      lastReadAt: WHEN,
      counterpartOnline: true,
    });
    expect(parsed).not.toHaveProperty("unreadCount");
    expect(parsed).not.toHaveProperty("lastReadAt");
    expect(parsed).not.toHaveProperty("counterpartOnline");
    expect(Object.keys(parsed)).toEqual(Object.keys(base));
  });

  it("applies the same privacy floor to the counterpart view", () => {
    const parsed = conversationSchema.parse({
      ...base,
      withUser: { ...WITH_USER, email: "secret@example.org", dealbreakers: {} },
    });
    expect(parsed.withUser).not.toHaveProperty("email");
    expect(parsed.withUser).not.toHaveProperty("dealbreakers");
  });
});

describe("conversationListSchema + query", () => {
  it("parses a list of conversations", () => {
    const list = conversationListSchema.parse({
      conversations: [
        {
          id: CONVERSATION,
          matchId: MATCH,
          status: "archived",
          openedAt: WHEN,
          closedAt: null,
          archivedAt: WHEN,
          lastActivityAt: WHEN,
          prompt: null,
          withUser: WITH_USER,
        },
      ],
    });
    expect(list.conversations).toHaveLength(1);
  });

  it("accepts the status filter and omits it when absent", () => {
    expect(conversationListQuerySchema.parse({}).status).toBeUndefined();
    expect(conversationListQuerySchema.parse({ status: "archived" }).status).toBe("archived");
    expect(conversationStatusFilterSchema.safeParse("pinned").success).toBe(false);
  });
});

describe("messages", () => {
  it("parses a message and a thread (oldest first)", () => {
    const message = {
      id: MESSAGE,
      conversationId: CONVERSATION,
      senderId: USER,
      body: "Hello!",
      createdAt: WHEN,
    };
    expect(messageSchema.parse(message)).toEqual(message);
    expect(messageListSchema.parse({ messages: [message] }).messages).toHaveLength(1);
  });

  it("the message wire shape has no read/delivery/reaction fields", () => {
    const parsed = messageSchema.parse({
      id: MESSAGE,
      conversationId: CONVERSATION,
      senderId: USER,
      body: "Hello!",
      createdAt: WHEN,
      readAt: WHEN,
      reactions: ["heart"],
    });
    expect(parsed).not.toHaveProperty("readAt");
    expect(parsed).not.toHaveProperty("reactions");
    expect(Object.keys(parsed)).toEqual(["id", "conversationId", "senderId", "body", "createdAt"]);
  });
});

describe("sendMessageRequestSchema", () => {
  it("accepts a trimmed, capped body", () => {
    expect(sendMessageRequestSchema.parse({ body: "  Hello!  " })).toEqual({ body: "Hello!" });
    expect(
      sendMessageRequestSchema.parse({ body: "a".repeat(CONVERSATION_MAX_MESSAGE_LENGTH) }),
    ).toEqual({ body: "a".repeat(CONVERSATION_MAX_MESSAGE_LENGTH) });
  });

  it("rejects empty, whitespace-only and oversized bodies", () => {
    expect(sendMessageRequestSchema.safeParse({ body: "" }).success).toBe(false);
    expect(sendMessageRequestSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(
      sendMessageRequestSchema.safeParse({ body: "a".repeat(CONVERSATION_MAX_MESSAGE_LENGTH + 1) })
        .success,
    ).toBe(false);
  });
});

describe("notification preferences (opt-in, default off)", () => {
  it("requires all three booleans on the stored shape", () => {
    expect(
      notificationPreferencesSchema.parse({
        newMatch: false,
        newMessage: true,
        quietHoursEnabled: false,
      }),
    ).toEqual({ newMatch: false, newMessage: true, quietHoursEnabled: false });
    expect(notificationPreferencesSchema.safeParse({ newMatch: false }).success).toBe(false);
  });

  it("the quiet-hours flag defaults to off everywhere it is defaulted", () => {
    expect(defaultNotificationPreferences).toEqual({
      newMatch: false,
      newMessage: false,
      quietHoursEnabled: false,
    });
  });

  it("the update request is partial and boolean-only — no other event types exist", () => {
    expect(updateNotificationPreferencesRequestSchema.parse({ newMessage: true })).toEqual({
      newMessage: true,
    });
    expect(updateNotificationPreferencesRequestSchema.parse({})).toEqual({});
    expect(updateNotificationPreferencesRequestSchema.safeParse({ newMatch: "yes" }).success).toBe(
      false,
    );
    expect(
      updateNotificationPreferencesRequestSchema.safeParse({
        newMatch: true,
        newMessage: true,
        someoneLikedYou: true,
      }).success,
    ).toBe(true); // extra keys are stripped, not accepted as event types
    expect(
      updateNotificationPreferencesRequestSchema.parse({
        newMatch: true,
        newMessage: true,
        someoneLikedYou: true,
      }),
    ).toEqual({ newMatch: true, newMessage: true });
  });
});
