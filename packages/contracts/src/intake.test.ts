import { describe, expect, it } from "vitest";

import { intakeAcceptedSchema, intakeRequestSchema } from "./intake.js";

const valid = {
  email: "person@example.com",
  locale: "fr",
  city: "Mons",
  gender: "nonbinary",
  ageConfirmed: true as const,
};

describe("intakeRequestSchema (curated intake, spec §3.1)", () => {
  it("accepts a complete declaration", () => {
    expect(intakeRequestSchema.parse(valid)).toEqual(valid);
  });

  it("trims the self-declared city", () => {
    expect(intakeRequestSchema.parse({ ...valid, city: "  Gent  " }).city).toBe("Gent");
  });

  it("rejects empty/short cities (coarse but present)", () => {
    expect(intakeRequestSchema.safeParse({ ...valid, city: "" }).success).toBe(false);
    expect(intakeRequestSchema.safeParse({ ...valid, city: "x" }).success).toBe(false);
  });

  it("rejects unknown gender buckets", () => {
    expect(intakeRequestSchema.safeParse({ ...valid, gender: "other" }).success).toBe(false);
  });

  it("requires the 18+ attestation", () => {
    const { ageConfirmed: _ignored, ...withoutAge } = valid;
    expect(intakeRequestSchema.safeParse(withoutAge).success).toBe(false);
    expect(intakeRequestSchema.safeParse({ ...valid, ageConfirmed: false }).success).toBe(false);
  });

  it("a false attestation fails with the stable ageAttestation rule (web-localizable)", () => {
    const result = intakeRequestSchema.safeParse({ ...valid, ageConfirmed: false });
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find((i) => i.path.includes("ageConfirmed"));
    expect(issue?.params).toEqual({ rule: "ageAttestation" });
  });

  it("the accepted response exposes no queue position (spec: none exists)", () => {
    const parsed = intakeAcceptedSchema.parse({ accepted: true });
    expect(Object.keys(parsed)).toEqual(["accepted"]);
    // Even if a position slipped in somewhere upstream, the contract strips
    // it: the parsed output can never carry one.
    const withPosition = intakeAcceptedSchema.parse({ accepted: true, position: 4 });
    expect(Object.keys(withPosition)).toEqual(["accepted"]);
    expect("position" in withPosition).toBe(false);
  });
});
