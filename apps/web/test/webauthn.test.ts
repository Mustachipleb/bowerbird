import { describe, expect, it } from "vitest";

import { base64UrlToBuffer, bufferToBase64Url, toCreationOptions } from "~/lib/webauthn";

/** Deterministic byte pattern covering 0, 255, and values that produce +//in base64. */
function testBytes(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, index) => (index * 97 + 13) % 256);
}

/** Same bytes, but typed as a plain ArrayBuffer for the conversion functions. */
function testBuffer(length: number): ArrayBuffer {
  return testBytes(length).buffer as ArrayBuffer;
}

describe("base64url conversions", () => {
  it("round-trips arbitrary bytes", () => {
    const encoded = bufferToBase64Url(testBuffer(64));
    const decoded = new Uint8Array(base64UrlToBuffer(encoded));
    expect(Array.from(decoded)).toEqual(Array.from(testBytes(64)));
  });

  it("produces URL-safe output: no +, / or = characters", () => {
    // Sweep many lengths so padding and +// generation are both exercised.
    for (const length of [1, 2, 3, 4, 5, 16, 31, 32, 33, 64, 100]) {
      const encoded = bufferToBase64Url(testBuffer(length));
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("matches the known vector for 'foobar'", () => {
    const bytes = new Uint8Array([102, 111, 111, 98, 97, 114]);
    const buffer = bytes.buffer as ArrayBuffer;
    expect(bufferToBase64Url(buffer)).toBe("Zm9vYmFy");
    expect(Array.from(new Uint8Array(base64UrlToBuffer("Zm9vYmFy")))).toEqual(Array.from(bytes));
  });

  it("handles the empty buffer", () => {
    expect(bufferToBase64Url(new ArrayBuffer(0))).toBe("");
    expect(base64UrlToBuffer("").byteLength).toBe(0);
  });
});

describe("toCreationOptions", () => {
  it("converts every base64url field to ArrayBuffer and preserves the rest", () => {
    const options = toCreationOptions({
      challenge: bufferToBase64Url(testBuffer(32)),
      rp: { id: "localhost", name: "Bowerbird" },
      user: {
        id: bufferToBase64Url(testBuffer(16)),
        name: "duo@bowerbird.test",
        displayName: "duo@bowerbird.test",
      },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      timeout: 60_000,
      excludeCredentials: [{ id: bufferToBase64Url(testBuffer(16)), type: "public-key" }],
    });

    expect(options.challenge).toBeInstanceOf(ArrayBuffer);
    expect(options.challenge.byteLength).toBe(32);
    expect(options.user.id).toBeInstanceOf(ArrayBuffer);
    expect(options.user.id.byteLength).toBe(16);
    expect(options.excludeCredentials?.[0]?.id).toBeInstanceOf(ArrayBuffer);
    expect(options.rp).toEqual({ id: "localhost", name: "Bowerbird" });
    expect(options.pubKeyCredParams).toEqual([{ type: "public-key", alg: -7 }]);
    expect(options.timeout).toBe(60_000);
  });

  it("works without excludeCredentials", () => {
    const options = toCreationOptions({
      challenge: bufferToBase64Url(testBuffer(32)),
      rp: { id: "localhost", name: "Bowerbird" },
      user: {
        id: bufferToBase64Url(testBuffer(16)),
        name: "duo@bowerbird.test",
        displayName: "duo@bowerbird.test",
      },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    });
    expect(options.excludeCredentials).toBeUndefined();
    expect(options.challenge).toBeInstanceOf(ArrayBuffer);
    expect(options.user.id).toBeInstanceOf(ArrayBuffer);
  });
});
