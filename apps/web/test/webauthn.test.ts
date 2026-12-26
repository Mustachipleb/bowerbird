import { describe, expect, it, vi } from "vitest";

import {
  assertionToPayload,
  base64UrlToBuffer,
  bufferToBase64Url,
  toCreationOptions,
  toRequestOptions,
} from "~/lib/webauthn";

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

describe("toRequestOptions", () => {
  it("converts challenge and allow-list ids to ArrayBuffer and preserves the rest", () => {
    const options = toRequestOptions({
      challenge: bufferToBase64Url(testBuffer(32)),
      rpId: "localhost",
      allowCredentials: [
        { id: bufferToBase64Url(testBuffer(16)), type: "public-key" },
        { id: bufferToBase64Url(testBuffer(32)), type: "public-key", transports: ["internal"] },
      ],
      timeout: 60_000,
      userVerification: "preferred",
    });

    expect(options.challenge).toBeInstanceOf(ArrayBuffer);
    expect(options.challenge.byteLength).toBe(32);
    expect(options.allowCredentials?.[0]?.id).toBeInstanceOf(ArrayBuffer);
    expect(options.allowCredentials?.[1]?.id.byteLength).toBe(32);
    expect(options.rpId).toBe("localhost");
    expect(options.timeout).toBe(60_000);
    expect(options.userVerification).toBe("preferred");
  });

  it("works without allowCredentials (the no-enumeration empty case)", () => {
    const options = toRequestOptions({
      challenge: bufferToBase64Url(testBuffer(32)),
      rpId: "localhost",
    });
    expect(options.allowCredentials).toBeUndefined();
    expect(options.challenge).toBeInstanceOf(ArrayBuffer);
  });
});

describe("assertionToPayload", () => {
  // happy-dom ships no WebAuthn classes; stub the one the helper
  // instanceof-checks and build credential-shaped objects around it.
  class FakeAssertionResponse {
    authenticatorData: ArrayBuffer = testBuffer(37);
    clientDataJSON: ArrayBuffer = testBuffer(120);
    signature: ArrayBuffer = testBuffer(70);
    userHandle: ArrayBuffer | null = testBuffer(16);
  }
  vi.stubGlobal("AuthenticatorAssertionResponse", FakeAssertionResponse);

  function credentialWith(overrides: Partial<FakeAssertionResponse> = {}): PublicKeyCredential {
    return {
      id: "cred-id-1",
      rawId: testBuffer(16),
      type: "public-key",
      response: Object.assign(new FakeAssertionResponse(), overrides),
    } as unknown as PublicKeyCredential;
  }

  it("sends id, rawId and the full assertion response — signature included", () => {
    const payload = assertionToPayload(credentialWith()) as {
      id: string;
      rawId: string;
      type: string;
      response: Record<string, string>;
    };
    expect(payload.id).toBe("cred-id-1");
    expect(payload.rawId).toBe(bufferToBase64Url(testBuffer(16)));
    expect(payload.type).toBe("public-key");
    // The regression this test exists for: SimpleWebAuthn rejects an
    // assertion whose response carries no signature ("was not a base64url
    // string"), which surfaced as a generic 401 on passkey login.
    expect(payload.response.signature).toBe(bufferToBase64Url(testBuffer(70)));
    expect(payload.response.authenticatorData).toBe(bufferToBase64Url(testBuffer(37)));
    expect(payload.response.clientDataJSON).toBe(bufferToBase64Url(testBuffer(120)));
    expect(payload.response.userHandle).toBe(bufferToBase64Url(testBuffer(16)));
  });

  it("omits userHandle when the authenticator returned none", () => {
    const payload = assertionToPayload(credentialWith({ userHandle: null })) as {
      response: Record<string, string>;
    };
    expect(payload.response.userHandle).toBeUndefined();
    expect(payload.response.signature).toBeDefined();
  });

  it("rejects a credential whose response is not an assertion response", () => {
    const credential = {
      id: "x",
      rawId: testBuffer(16),
      type: "public-key",
      response: {},
    } as unknown as PublicKeyCredential;
    expect(() => assertionToPayload(credential)).toThrow(/Unexpected credential type/);
  });
});
