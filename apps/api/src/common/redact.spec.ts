import { describe, expect, it } from "@jest/globals";

import { redactError, redactText } from "./redact.js";

describe("redactText", () => {
  it("masks email addresses in free text", () => {
    expect(redactText("failed for test@example.org")).toBe(
      "failed for [redacted-email]",
    );
    expect(redactText("a+b.user@sub.domain.co.uk and x@y.io")).toBe(
      "[redacted-email] and [redacted-email]",
    );
    // Not an email: no TLD, or bare word.
    expect(redactText("user@example")).toBe("user@example");
    expect(redactText("no emails here")).toBe("no emails here");
  });

  it("masks secret-looking URL params but keeps harmless ones", () => {
    expect(
      redactText("visit https://app.example/join?token=abc123def456 to continue"),
    ).toBe("visit https://app.example/join?token=[redacted] to continue");
    expect(redactText("/auth?code=xyz&lang=nl")).toBe("/auth?code=[redacted]&lang=nl");
    expect(redactText("?access_token=abc&api_key=secret")).toBe(
      "?access_token=[redacted]&api_key=[redacted]",
    );
    // `challengeId` (WebAuthn) is a secret too.
    expect(redactText("?challengeId=9f8e7d")).toBe("?challengeId=[redacted]");
    // Case-insensitive param names.
    expect(redactText("?TOKEN=abc")).toBe("?TOKEN=[redacted]");
    // Params that merely *contain* a secret word are not secrets.
    expect(redactText("?retokenize=1&encode=2")).toBe("?retokenize=1&encode=2");
  });

  it("applies both masks in one string", () => {
    expect(
      redactText("mail to jane@example.org failed; link ?token=aaa was stale"),
    ).toBe("mail to [redacted-email] failed; link ?token=[redacted] was stale");
  });
});

describe("redactError", () => {
  it("redacts name, message and stack of Error instances", () => {
    const error = new Error("delivery failed for bob@example.org ?token=zzz");
    const redacted = redactError(error);
    expect(redacted.name).toBe("Error");
    expect(redacted.message).toBe("delivery failed for [redacted-email] ?token=[redacted]");
    expect(redacted.stack).toBeDefined();
    expect(redacted.stack).toContain("[redacted-email]");
    expect(redacted.stack).not.toContain("bob@example.org");
  });

  it("keeps the name of subclasses", () => {
    class DeliveryError extends Error {
      constructor(message: string) {
        super(message);
        this.name = "DeliveryError";
      }
    }
    expect(redactError(new DeliveryError("to alice@example.org")).name).toBe("DeliveryError");
  });

  it("handles non-Error throws without crashing", () => {
    expect(redactError("string throw carol@example.org")).toEqual({
      name: "NonError",
      message: "string throw [redacted-email]",
    });
    expect(redactError(null)).toEqual({ name: "NonError", message: "null" });
    expect(redactError(42)).toEqual({ name: "NonError", message: "42" });
  });
});