import { describe, expect, it } from "vitest";

import {
  DAILY_SET_SIZE_DEFAULT,
  DAILY_SET_SIZE_MAX,
  DAILY_SET_SIZE_MIN,
  INTEREST_TTL_DAYS,
  RECENTLY_SHOWN_WINDOW_DAYS,
  WHY_BULLET_KEYS,
  dailySetSchema,
  historyEntrySchema,
  introductionCandidateSchema,
  introductionHistorySchema,
  interestAcceptedSchema,
  interestRequestSchema,
  matchListSchema,
  matchSchema,
  restingRequestSchema,
  restingStateSchema,
  roundOutcomeSchema,
  whyBulletSchema,
} from "./matching.js";

const CANDIDATE = {
  userId: "11111111-1111-4111-8111-111111111111",
  gender: "nonbinary",
  pronouns: "they/them",
  birthYear: 1992,
  city: "Gent",
  bio: "Slow mornings, long walks.",
  languages: ["nl", "en"],
  photoIds: ["22222222-2222-4222-8222-222222222222"],
};

describe("introductionCandidateSchema (the privacy floor, spec §4.3)", () => {
  it("parses a full candidate view", () => {
    expect(introductionCandidateSchema.parse(CANDIDATE)).toEqual(CANDIDATE);
  });

  it("carries nullable declarations as null — an empty bower is a valid candidate", () => {
    const sparse = introductionCandidateSchema.parse({
      ...CANDIDATE,
      gender: null,
      pronouns: null,
      birthYear: null,
      city: null,
      bio: null,
      languages: [],
      photoIds: [],
    });
    expect(sparse.languages).toEqual([]);
  });

  it("strips everything outside the floor — no email, dealbreakers, values or exposure", () => {
    // Even if a buggy service attaches extra fields, the wire shape cannot
    // carry them: zod strips unknown keys, so the response stays minimal.
    const parsed = introductionCandidateSchema.parse({
      ...CANDIDATE,
      email: "secret@example.org",
      dealbreakers: { children: { position: "dont_want" } },
      questionnaire: { values: ["honesty"] },
      exposureCount: 42,
      attraction: ["women"],
    });
    expect(parsed).not.toHaveProperty("email");
    expect(parsed).not.toHaveProperty("dealbreakers");
    expect(parsed).not.toHaveProperty("questionnaire");
    expect(parsed).not.toHaveProperty("exposureCount");
    expect(parsed).not.toHaveProperty("attraction");
    expect(Object.keys(parsed).sort()).toEqual(
      ["bio", "birthYear", "city", "gender", "languages", "photoIds", "pronouns", "userId"].sort(),
    );
  });

  it("rejects a non-uuid user or photo ids", () => {
    expect(introductionCandidateSchema.safeParse({ ...CANDIDATE, userId: "me" }).success).toBe(
      false,
    );
    expect(
      introductionCandidateSchema.safeParse({ ...CANDIDATE, photoIds: ["photo-1"] }).success,
    ).toBe(false);
  });
});

describe("whyBulletSchema (explanations, never scores — spec §2.2)", () => {
  it("accepts every declared bullet key", () => {
    for (const key of WHY_BULLET_KEYS) {
      expect(whyBulletSchema.safeParse({ key }).success).toBe(true);
    }
  });

  it("has exactly the reviewed keys — no score, rank or band bullet", () => {
    expect(WHY_BULLET_KEYS).toEqual([
      "sharedIntent",
      "sharedValues",
      "sharedLanguage",
      "sameCity",
      "elsewhereInBelgium",
    ]);
  });

  it("carries primitive params and rejects nested/unknown ones", () => {
    expect(
      whyBulletSchema.parse({ key: "sharedIntent", params: { intent: "relationship" } }),
    ).toEqual({ key: "sharedIntent", params: { intent: "relationship" } });
    expect(
      whyBulletSchema.safeParse({ key: "sharedValues", params: { values: ["honesty", "humor"] } })
        .success,
    ).toBe(true);
    expect(whyBulletSchema.safeParse({ key: "sameCity", params: { count: 2 } }).success).toBe(true);
    expect(whyBulletSchema.safeParse({ key: "score", params: {} }).success).toBe(false);
    expect(
      whyBulletSchema.safeParse({ key: "sharedIntent", params: { nested: { a: 1 } } }).success,
    ).toBe(false);
  });
});

describe("matching constants (single source for API job, contracts and web)", () => {
  it("pins the daily-set clamp and interest TTL (TODO P1-1/P1-2 decisions)", () => {
    expect(DAILY_SET_SIZE_MIN).toBe(3);
    expect(DAILY_SET_SIZE_MAX).toBe(5);
    expect(DAILY_SET_SIZE_DEFAULT).toBe(5);
    expect(DAILY_SET_SIZE_MIN).toBeLessThanOrEqual(DAILY_SET_SIZE_DEFAULT);
    expect(DAILY_SET_SIZE_DEFAULT).toBeLessThanOrEqual(DAILY_SET_SIZE_MAX);
    expect(INTEREST_TTL_DAYS).toBe(7);
    expect(RECENTLY_SHOWN_WINDOW_DAYS).toBe(14);
  });
});

describe("roundOutcomeSchema (matched or neutral closure — spec §4.3)", () => {
  it("matched carries a match id; closed carries nothing else", () => {
    const matchId = "33333333-3333-4333-8333-333333333333";
    expect(roundOutcomeSchema.parse({ outcome: "matched", matchId })).toEqual({
      outcome: "matched",
      matchId,
    });
    expect(roundOutcomeSchema.parse({ outcome: "closed", matchId: null })).toEqual({
      outcome: "closed",
      matchId: null,
    });
  });

  it("rejects a matched outcome without a match id or a closed outcome with one", () => {
    expect(roundOutcomeSchema.safeParse({ outcome: "matched", matchId: null }).success).toBe(false);
    expect(
      roundOutcomeSchema.safeParse({
        outcome: "closed",
        matchId: "33333333-3333-4333-8333-333333333333",
      }).success,
    ).toBe(false);
    // No "declined"/"passed" outcome exists — nothing may reveal who said no.
    expect(roundOutcomeSchema.safeParse({ outcome: "declined", matchId: null }).success).toBe(
      false,
    );
  });
});

describe("dailySetSchema (GET /api/me/introductions/today)", () => {
  const second = { ...CANDIDATE, userId: "44444444-4444-4444-8444-444444444444" };
  const set = {
    date: "2026-12-27",
    introductions: [
      { candidate: CANDIDATE, why: [{ key: "sharedIntent", params: { intent: "friends" } }] },
      { candidate: second, why: [{ key: "sharedLanguage", params: { language: "nl" } }] },
    ],
    outgoingInterestUsed: false,
    pendingInterest: null,
    closure: null,
    resting: false,
  };

  it("parses a full daily set", () => {
    expect(dailySetSchema.parse(set)).toEqual(set);
  });

  it("requires at least one why bullet per introduction — never a bare card", () => {
    expect(
      dailySetSchema.safeParse({
        ...set,
        introductions: [{ candidate: CANDIDATE, why: [] }],
      }).success,
    ).toBe(false);
  });

  it("accepts the empty pool — never padded or faked", () => {
    expect(
      dailySetSchema.parse({ ...set, introductions: [], outgoingInterestUsed: true }).introductions,
    ).toEqual([]);
  });

  it("carries pending-interest expiry and round closure", () => {
    const parsed = dailySetSchema.parse({
      ...set,
      introductions: [set.introductions[0]],
      pendingInterest: { expiresAt: "2027-01-03T04:00:00.000Z" },
      closure: { outcome: "closed", matchId: null },
    });
    expect(parsed.pendingInterest?.expiresAt).toBe("2027-01-03T04:00:00.000Z");
    expect(parsed.closure).toEqual({ outcome: "closed", matchId: null });
  });

  it("rejects a non-date `date` and a bad closure", () => {
    expect(dailySetSchema.safeParse({ ...set, date: "27-12-2026" }).success).toBe(false);
    expect(
      dailySetSchema.safeParse({
        ...set,
        introductions: [set.introductions[0]],
        closure: { outcome: "matched" },
      }).success,
    ).toBe(false);
  });
});

describe("resting mode schemas (IDEAS.MD idea 6)", () => {
  const SET_FIXTURE = {
    date: "2026-12-27",
    introductions: [],
    outgoingInterestUsed: false,
    pendingInterest: null,
    closure: null,
  };

  it("dailySet carries the resting flag — the calm line's switch", () => {
    expect(dailySetSchema.parse({ ...SET_FIXTURE, resting: true }).resting).toBe(true);
    expect(dailySetSchema.safeParse({ ...SET_FIXTURE, resting: undefined }).success).toBe(false);
  });

  it("resting durations are a fixed enum — no arbitrary dates", () => {
    for (const duration of ["1w", "1m", "3m", "indefinite"]) {
      expect(restingRequestSchema.safeParse({ action: "rest", duration }).success).toBe(true);
    }
    expect(restingRequestSchema.safeParse({ action: "rest", duration: "2d" }).success).toBe(false);
    expect(restingRequestSchema.safeParse({ action: "rest" }).success).toBe(false);
  });

  it("an indefinite rest is resting with no end date — never a fake date", () => {
    expect(restingStateSchema.parse({ resting: true, restingUntil: null })).toEqual({
      resting: true,
      restingUntil: null,
    });
  });

  it("resume is an action, not a null duration", () => {
    expect(restingRequestSchema.parse({ action: "resume" })).toEqual({ action: "resume" });
  });

  it("resting state carries the marker or null — never a stale date", () => {
    expect(
      restingStateSchema.parse({ resting: true, restingUntil: "2027-01-04T00:00:00.000Z" }),
    ).toEqual({ resting: true, restingUntil: "2027-01-04T00:00:00.000Z" });
    expect(restingStateSchema.parse({ resting: false, restingUntil: null })).toEqual({
      resting: false,
      restingUntil: null,
    });
  });
});

describe("interest protocol (bilateral opt-in, yes only — spec §2/§4.3)", () => {
  it("validates the interest request", () => {
    expect(interestRequestSchema.parse({ toUserId: CANDIDATE.userId })).toEqual({
      toUserId: CANDIDATE.userId,
    });
    expect(interestRequestSchema.safeParse({ toUserId: "nope" }).success).toBe(false);
    // No "pass"/"skip" field exists — interest is only ever yes.
    expect(
      interestRequestSchema.safeParse({ toUserId: CANDIDATE.userId, pass: true }).success,
    ).toBe(true);
    expect(
      interestRequestSchema.parse({ toUserId: CANDIDATE.userId, pass: true }),
    ).not.toHaveProperty("pass");
  });

  it("accepts only the literal true acknowledgement — no rejection info exists", () => {
    expect(interestAcceptedSchema.parse({ accepted: true })).toEqual({ accepted: true });
    expect(interestAcceptedSchema.safeParse({ accepted: false }).success).toBe(false);
    expect(interestAcceptedSchema.safeParse({}).success).toBe(false);
    // Even if a service tried to attach rejection info, the wire shape
    // strips it — there is nothing to leak.
    const parsed = interestAcceptedSchema.parse({ accepted: true, declinedBy: "x" });
    expect(parsed).toEqual({ accepted: true });
  });
});

describe("match + history schemas", () => {
  const match = {
    id: "55555555-5555-4555-8555-555555555555",
    status: "active",
    matchedAt: "2026-12-27T04:05:00.000Z",
    withUser: CANDIDATE,
  };

  it("parses a match with the candidate privacy floor", () => {
    expect(matchSchema.parse(match)).toEqual(match);
    expect(matchListSchema.parse({ matches: [match] }).matches).toHaveLength(1);
  });

  it("parses round history — matched links a match, closed reveals nothing", () => {
    const entries = introductionHistorySchema.parse({
      entries: [
        { date: "2026-12-27", outcome: "matched", matchId: match.id },
        { date: "2026-12-20", outcome: "closed", matchId: null },
      ],
    }).entries;
    expect(entries[0]).toEqual({ date: "2026-12-27", outcome: "matched", matchId: match.id });
    expect(entries[1]).toEqual({ date: "2026-12-20", outcome: "closed", matchId: null });
  });

  it("history entries carry a date and only the two outcomes", () => {
    expect(historyEntrySchema.safeParse({ outcome: "closed", matchId: null }).success).toBe(false);
    expect(
      historyEntrySchema.safeParse({ date: "2026-12-27", outcome: "seen", matchId: null }).success,
    ).toBe(false);
  });
});
