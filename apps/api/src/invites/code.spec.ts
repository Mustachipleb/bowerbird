import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
} from "@bowerbird/contracts";

import { formatInviteCode, generateInviteCode } from "./code.js";

describe("generateInviteCode", () => {
  it("produces 16 characters from the confusion-free alphabet", () => {
    for (let i = 0; i < 500; i += 1) {
      const code = generateInviteCode();
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      expect(code).toMatch(/^[0-9A-Z]+$/);
      for (const char of code) {
        expect(INVITE_CODE_ALPHABET).toContain(char);
      }
      // No look-alike characters (I/L/O/U are not in the alphabet at all).
      expect(code).not.toMatch(/[ILOU]/);
    }
  });

  it("does not repeat across 10k generations (birthday-bound is ~1.5e-12)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i += 1) {
      const code = generateInviteCode();
      expect(seen.has(code)).toBe(false);
      seen.add(code);
    }
  });

  it("normalizes back through the shared contract helper", () => {
    const code = generateInviteCode();
    expect(normalizeInviteCode(formatInviteCode(code))).toBe(code);
  });
});

describe("formatInviteCode", () => {
  it("groups in fours for humans", () => {
    expect(formatInviteCode("0123456789ABCDEF")).toBe("0123-4567-89AB-CDEF");
  });
});
