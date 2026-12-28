import { describe, expect, it } from "vitest";

import {
  APPEAL_ITEM_STATUSES,
  APPEAL_KINDS,
  EXIT_FEEDBACK_REASONS,
  MEMBER_AFFECTING_ACTIONS,
  MODERATION_ACTIONS,
  REPORT_MAX_DETAILS_LENGTH,
  STATEMENT_MAX_LENGTH,
  appealResolutionRequestSchema,
  appealRequestSchema,
  appealSchema,
  blockRequestSchema,
  complaintRequestSchema,
  exitFeedbackRequestSchema,
  exportConversationSchema,
  exportSchema,
  moderationActionRequestSchema,
  moderationNoticeListSchema,
  moderationReportListQuerySchema,
  moderationReportSchema,
  moderationStatusSchema,
  reportListSchema,
  reportRequestSchema,
  reportSchema,
  transparencyMetricsSchema,
} from "./trust.js";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const REPORT = "33333333-3333-4333-8333-333333333333";
const APPEAL = "44444444-4444-4444-8444-444444444444";
const WHEN = "2026-12-27T10:00:00.000Z";

describe("report/block wire shapes", () => {
  it("parses a valid report request (category closed set, details capped)", () => {
    expect(
      reportRequestSchema.parse({
        targetType: "user",
        targetUserId: OTHER,
        category: "harassment",
        details: "Repeated unwanted messages.",
      }),
    ).toEqual({
      targetType: "user",
      targetUserId: OTHER,
      category: "harassment",
      details: "Repeated unwanted messages.",
    });
    // Details are optional.
    expect(
      reportRequestSchema.parse({ targetType: "user", targetUserId: OTHER, category: "other" }),
    ).toEqual({ targetType: "user", targetUserId: OTHER, category: "other" });
    // Only "user" targets exist in the beta.
    expect(() =>
      reportRequestSchema.parse({ targetType: "message", targetUserId: OTHER, category: "other" }),
    ).toThrow();
    // Overlong details are rejected (trimmed bounds).
    expect(() =>
      reportRequestSchema.parse({
        targetType: "user",
        targetUserId: OTHER,
        category: "other",
        details: "x".repeat(REPORT_MAX_DETAILS_LENGTH + 1),
      }),
    ).toThrow();
    // Unknown categories are rejected — the set is closed.
    expect(() =>
      reportRequestSchema.parse({ targetType: "user", targetUserId: OTHER, category: "vibes" }),
    ).toThrow();
  });

  it("parses one's own report view — status + statement, never a public count", () => {
    const parsed = reportSchema.parse({
      id: REPORT,
      category: "harassment",
      status: "resolved",
      createdAt: WHEN,
      resolution: "warning",
      statementOfReason: "We warned the member about their messages.",
      appealStatus: "none",
    });
    expect(parsed.status).toBe("resolved");
    // The wire shape has no reporter/target identity and no count fields —
    // strip-check: unknown keys are removed, nothing extra survives.
    const stripped = reportSchema.parse({ ...parsed, reporterUserId: OTHER, publicCount: 42 });
    expect("reporterUserId" in stripped).toBe(false);
    expect("publicCount" in stripped).toBe(false);
  });

  it("parses the report list (own reports only)", () => {
    const list = reportListSchema.parse({
      reports: [
        {
          id: REPORT,
          category: "spam_or_scam",
          status: "pending",
          createdAt: WHEN,
          resolution: null,
          statementOfReason: null,
          appealStatus: "none",
        },
      ],
    });
    expect(list.reports).toHaveLength(1);
  });

  it("parses the block request", () => {
    expect(blockRequestSchema.parse({ userId: OTHER })).toEqual({ userId: OTHER });
    expect(() => blockRequestSchema.parse({ userId: "not-a-uuid" })).toThrow();
  });
});

describe("moderation contracts (admin-only, DSA records)", () => {
  it("parses moderation actions; member-affecting actions are named", () => {
    expect(
      moderationActionRequestSchema.parse({ action: "warning", statementOfReason: "Why." }),
    ).toEqual({ action: "warning", statementOfReason: "Why." });
    expect(moderationActionRequestSchema.parse({ action: "dismiss" })).toEqual({
      action: "dismiss",
    });
    expect(MEMBER_AFFECTING_ACTIONS).toEqual(["warning", "suspension", "ban"]);
    expect(MODERATION_ACTIONS).toContain("pause_invites");
    expect(MODERATION_ACTIONS).toContain("resume_invites");
    expect(() => moderationActionRequestSchema.parse({ action: "delete_account" })).toThrow();
    // Overlong statements are rejected.
    expect(() =>
      moderationActionRequestSchema.parse({
        action: "ban",
        statementOfReason: "x".repeat(STATEMENT_MAX_LENGTH + 1),
      }),
    ).toThrow();
  });

  it("the admin queue view carries both member ids (internal only)", () => {
    const queue = moderationReportSchema.parse({
      id: REPORT,
      category: "harassment",
      status: "pending",
      createdAt: WHEN,
      resolution: null,
      statementOfReason: null,
      appealStatus: "none",
      reporterUserId: USER,
      targetUserId: OTHER,
      details: "Details.",
      reviewedAt: null,
      reviewedByUserId: null,
    });
    expect(queue.reporterUserId).toBe(USER);
    expect(queue.targetUserId).toBe(OTHER);
  });

  it("moderation status is timestamps, not flags", () => {
    expect(moderationStatusSchema.parse({ suspendedAt: null, bannedAt: WHEN })).toEqual({
      suspendedAt: null,
      bannedAt: WHEN,
    });
  });

  it("parses the queue filter, the appeal resolution and the notices list", () => {
    // Queue filter: optional status, closed set.
    expect(moderationReportListQuerySchema.parse({}).status).toBeUndefined();
    expect(moderationReportListQuerySchema.parse({ status: "pending" }).status).toBe("pending");
    expect(() => moderationReportListQuerySchema.parse({ status: "nope" })).toThrow();

    // Appeal resolution: upheld/rejected, statement required (Art. 17).
    expect(
      appealResolutionRequestSchema.parse({ status: "upheld", statementOfReason: "Reversed." }),
    ).toEqual({ status: "upheld", statementOfReason: "Reversed." });
    expect(() => appealResolutionRequestSchema.parse({ status: "upheld" })).toThrow();
    expect(() =>
      appealResolutionRequestSchema.parse({ status: "maybe", statementOfReason: "x" }),
    ).toThrow();

    // Notices: the affected member's view — resolution + statement, no
    // reporter identity anywhere (the report view cannot carry one).
    const notices = moderationNoticeListSchema.parse({
      notices: [
        {
          id: REPORT,
          category: "harassment",
          status: "resolved",
          createdAt: WHEN,
          resolution: "suspension",
          statementOfReason: "Your messages harmed another member.",
          appealStatus: "none",
        },
      ],
    });
    expect(notices.notices[0]?.resolution).toBe("suspension");
    const raw = notices.notices[0] as Record<string, unknown>;
    expect("reporterUserId" in raw).toBe(false);
    expect("details" in raw).toBe(false);
  });
});

describe("appeals & complaints (DSA Art. 20)", () => {
  it("parses an appeal (tied to a report) and a complaint (not tied)", () => {
    expect(appealRequestSchema.parse({ details: "I disagree with the outcome." })).toEqual({
      details: "I disagree with the outcome.",
    });
    expect(complaintRequestSchema.parse({ details: "The service misled me." })).toEqual({
      details: "The service misled me.",
    });
    expect(() => appealRequestSchema.parse({ details: "" })).toThrow();
  });

  it("parses one appeal record (own or admin view)", () => {
    const parsed = appealSchema.parse({
      id: APPEAL,
      kind: "appeal",
      reportId: REPORT,
      status: "submitted",
      details: "Please reconsider.",
      createdAt: WHEN,
      reviewedAt: null,
      resolution: null,
      statementOfReason: null,
    });
    expect(parsed.kind).toBe("appeal");
    // A complaint has no report.
    const complaint = appealSchema.parse({ ...parsed, kind: "complaint", reportId: null });
    expect(complaint.reportId).toBeNull();
    expect(APPEAL_KINDS).toEqual(["appeal", "complaint"]);
    expect(APPEAL_ITEM_STATUSES).toEqual(["submitted", "upheld", "rejected"]);
  });
});

describe("transparency metrics (aggregate only — DSA Art. 15 / spec §5)", () => {
  it("parses aggregate counts and the gender-balance share — never per-member data", () => {
    const metrics = transparencyMetricsSchema.parse({
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      reportsReceived: 12,
      reportsResolved: 9,
      reportsDismissed: 3,
      moderationActions: { warning: 4, suspension: 2, ban: 1, pauseInvites: 1, resumeInvites: 1 },
      appealsReceived: 2,
      appealsUpheld: 1,
      medianFirstResponseDays: 1.5,
      genderBalance: { women: 120, men: 90, nonbinary: 10, undisclosed: 30 },
    });
    expect(metrics.reportsReceived).toBe(12);
    expect(metrics.genderBalance.undisclosed).toBe(30);
    // Negative counts are rejected.
    expect(() =>
      transparencyMetricsSchema.parse({
        periodStart: "2026-01-01",
        periodEnd: "2026-12-31",
        reportsReceived: -1,
        reportsResolved: 0,
        reportsDismissed: 0,
        moderationActions: { warning: 0, suspension: 0, ban: 0, pauseInvites: 0, resumeInvites: 0 },
        appealsReceived: 0,
        appealsUpheld: 0,
        medianFirstResponseDays: null,
        genderBalance: { women: 0, men: 0, nonbinary: 0, undisclosed: 0 },
      }),
    ).toThrow();
  });
});

describe("export schema (GDPR Art. 15/20 — product decision 2026-12-26)", () => {
  it("parses a full export with the privacy-floor counterpart", () => {
    const parsed = exportSchema.parse({
      exportedAt: WHEN,
      account: {
        id: USER,
        email: "duo@bowerbird.test",
        locale: "nl",
        createdAt: WHEN,
        restingUntil: null,
        restingIndefinitely: false,
      },
      profile: null,
      photos: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          contentType: "image/jpeg",
          width: 800,
          height: 600,
          sizeBytes: 1234,
          createdAt: WHEN,
          data: "base64-bytes",
        },
      ],
      passkeys: [{ id: "bbbbbbbb-2222-4222-8222-222222222222", createdAt: WHEN, lastUsedAt: null }],
      pushSubscriptions: [{ endpoint: "https://push.example.org/send/mp0_abc", createdAt: WHEN }],
      invites: [{ code: "ABCDEFGH23456789", createdAt: WHEN, expiresAt: WHEN, redeemedAt: null }],
      conversations: [
        {
          id: "cccccccc-3333-4333-8333-333333333333",
          status: "active",
          openedAt: WHEN,
          closedAt: null,
          archivedAt: null,
          lastActivityAt: WHEN,
          withUser: {
            userId: OTHER,
            gender: null,
            pronouns: null,
            birthYear: null,
            city: null,
            bio: null,
            languages: [],
            photoIds: [],
          },
          messages: [
            {
              id: "dddddddd-5555-4555-8555-555555555555",
              conversationId: "cccccccc-3333-4333-8333-333333333333",
              senderId: USER,
              body: "Hoi!",
              createdAt: WHEN,
            },
          ],
        },
      ],
      reports: [
        {
          id: REPORT,
          category: "other",
          status: "pending",
          createdAt: WHEN,
          resolution: null,
          statementOfReason: null,
          appealStatus: "none",
        },
      ],
      notificationPreferences: { newMatch: false, newMessage: false, quietHoursEnabled: false },
    });
    expect(parsed.photos[0]?.data).toBe("base64-bytes");
    expect(parsed.conversations[0]?.withUser.userId).toBe(OTHER);
  });

  it("the exported conversation counterpart is the privacy floor (no email/dealbreakers)", () => {
    const conversation = exportConversationSchema.parse({
      id: "cccccccc-3333-4333-8333-333333333333",
      status: "closed",
      openedAt: WHEN,
      closedAt: WHEN,
      archivedAt: null,
      lastActivityAt: WHEN,
      withUser: {
        userId: OTHER,
        gender: "woman",
        pronouns: "she/her",
        birthYear: 1990,
        city: "Gent",
        bio: null,
        languages: ["nl"],
        photoIds: [],
      },
      messages: [],
    });
    const raw = conversation.withUser as Record<string, unknown>;
    expect("email" in raw).toBe(false);
    expect("dealbreakers" in raw).toBe(false);
    expect("questionnaire" in raw).toBe(false);
  });
});

describe("exit feedback (optional, anonymous — erasure moment)", () => {
  it("accepts any subset of the fixed reason keys — and an empty skip", () => {
    for (const reason of EXIT_FEEDBACK_REASONS) {
      expect(exitFeedbackRequestSchema.safeParse({ reasons: [reason] }).success).toBe(true);
    }
    expect(
      exitFeedbackRequestSchema.parse({ reasons: ["foundSomeone", "tooQuiet"] }).reasons,
    ).toEqual(["foundSomeone", "tooQuiet"]);
    expect(exitFeedbackRequestSchema.parse({ reasons: [] })).toEqual({ reasons: [] });
  });

  it("has no free-text field — the closed set is the whole answer", () => {
    const parsed = exitFeedbackRequestSchema.safeParse({
      reasons: ["foundSomeone"],
      details: "they moved to Lisbon",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && "details" in parsed.data).toBe(false);
  });

  it("rejects a reason outside the closed set", () => {
    expect(exitFeedbackRequestSchema.safeParse({ reasons: ["hateTheApp"] }).success).toBe(false);
  });
});
