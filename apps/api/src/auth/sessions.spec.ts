import { newSessionToken, hashToken } from "./sessions.service.js";

describe("session tokens", () => {
  it("tokens are 256-bit, base64url, and never repeat", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const token = newSessionToken();
      // 32 bytes → 43 base64url chars
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(seen.has(token)).toBe(false);
      seen.add(token);
    }
  });

  it("hashing is deterministic, collision-free in practice, and one-way", () => {
    const token = newSessionToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token + "x")).not.toBe(hashToken(token));
  });

  it("the hash does not contain the token (DB leak ≠ usable sessions)", () => {
    const token = newSessionToken();
    expect(hashToken(token)).not.toContain(token);
  });
});
