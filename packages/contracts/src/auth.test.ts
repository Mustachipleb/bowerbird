import { describe, expect, it } from "vitest";

import { magicLinkRequestSchema, sessionUserSchema } from "./auth.js";
import { errorResponseSchema } from "./errors.js";

describe("magicLinkRequestSchema", () => {
  it("accepts an email with optional locale", () => {
    expect(magicLinkRequestSchema.parse({ email: "a@b.be" })).toEqual({ email: "a@b.be" });
    expect(magicLinkRequestSchema.parse({ email: "a@b.be", locale: "fr" }).locale).toBe("fr");
  });

  it("rejects malformed emails and unknown locales", () => {
    expect(magicLinkRequestSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(magicLinkRequestSchema.safeParse({ email: "a@b.be", locale: "de" }).success).toBe(
      false,
    );
  });
});

describe("sessionUserSchema", () => {
  const user = {
    id: "2c5ea6c1-6a4a-4e01-9b1c-4f6c2ba9d3e1",
    email: "member@example.com",
    locale: "nl",
    role: "member",
    passkeyCount: 0,
  };

  it("parses the session user shape", () => {
    expect(sessionUserSchema.parse(user)).toEqual(user);
  });

  it("rejects unknown roles and negative passkey counts", () => {
    expect(sessionUserSchema.safeParse({ ...user, role: "superuser" }).success).toBe(false);
    expect(sessionUserSchema.safeParse({ ...user, passkeyCount: -1 }).success).toBe(false);
  });
});

describe("errorResponseSchema", () => {
  it("requires code + message", () => {
    expect(errorResponseSchema.parse({ code: "not_found", message: "Gone fishing" })).toEqual({
      code: "not_found",
      message: "Gone fishing",
    });
    expect(errorResponseSchema.safeParse({ code: "x" }).success).toBe(false);
  });
});
