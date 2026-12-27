import { describe, expect, it } from "vitest";

import {
  INVITE_CODE_LENGTH,
  inviteBalanceSchema,
  inviteCodeSchema,
  inviteCreateResponseSchema,
  inviteRedeemRequestSchema,
  normalizeInviteCode,
} from "./invites.js";

describe("invite codes", () => {
  it("normalizes separators and case", () => {
    expect(normalizeInviteCode("abcd-1234 efgh-5678")).toBe("ABCD1234EFGH5678");
  });

  it("accepts a normalized 16-char code", () => {
    const code = "0".repeat(INVITE_CODE_LENGTH);
    expect(inviteCodeSchema.parse(code)).toBe(code);
  });

  it("rejects wrong lengths and foreign characters", () => {
    expect(inviteCodeSchema.safeParse("TOOSHORT").success).toBe(false);
    expect(inviteCodeSchema.safeParse("I/L/O/U-are-not-in-the-alphabet!!").success).toBe(false);
  });

  it("redeem requires an explicit 18+ attestation (only true validates)", () => {
    const base = {
      code: "0123456789ABCDEFGHJKMNPQRSTVWXYZ".slice(0, INVITE_CODE_LENGTH),
      email: "person@example.com",
      locale: "nl",
    };
    expect(inviteRedeemRequestSchema.safeParse({ ...base, ageConfirmed: true }).success).toBe(true);
    expect(inviteRedeemRequestSchema.safeParse({ ...base, ageConfirmed: false }).success).toBe(
      false,
    );
    expect(inviteRedeemRequestSchema.safeParse(base).success).toBe(false);
    expect(inviteRedeemRequestSchema.safeParse({ ...base, ageConfirmed: "true" }).success).toBe(
      false,
    );
  });

  it("a false attestation fails with the stable ageAttestation rule (web-localizable)", () => {
    const result = inviteRedeemRequestSchema.safeParse({
      code: "0123456789ABCDEFGHJKMNPQRSTVWXYZ".slice(0, INVITE_CODE_LENGTH),
      email: "person@example.com",
      locale: "nl",
      ageConfirmed: false,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find((i) => i.path.includes("ageConfirmed"));
    expect(issue?.params).toEqual({ rule: "ageAttestation" });
  });
});

describe("invite balance (spec §3.1: 2/month banked to 5, standing only)", () => {
  it("parses the member-visible shape", () => {
    const balance = inviteBalanceSchema.parse({
      available: 3,
      cap: 5,
      perMonth: 2,
      issued: 1,
      paused: false,
    });
    expect(balance.available).toBe(3);
  });

  it("rejects negative values", () => {
    expect(
      inviteBalanceSchema.safeParse({
        available: -1,
        cap: 5,
        perMonth: 2,
        issued: 0,
        paused: false,
      }).success,
    ).toBe(false);
  });

  it("invite creation response carries code + expiry only", () => {
    const parsed = inviteCreateResponseSchema.parse({
      code: "0123456789ABCDEF",
      expiresAt: "2027-01-25T00:00:00.000Z",
    });
    expect(Object.keys(parsed).sort()).toEqual(["code", "expiresAt"]);
  });
});
