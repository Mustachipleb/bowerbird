import { BadRequestException } from "@nestjs/common";
import {
  intakeRequestSchema,
  profileUpdateSchema,
  type FieldIssue,
} from "@bowerbird/contracts";

import { ZodPipe } from "./zod.pipe.js";

describe("ZodPipe", () => {
  const pipe = new ZodPipe(intakeRequestSchema);

  it("passes validated data through (parsed, trimmed)", () => {
    const input = {
      email: "Person@Example.com",
      locale: "nl",
      city: "  Antwerpen ",
      gender: "woman",
      ageConfirmed: true,
    };
    expect(pipe.transform(input)).toEqual({
      email: "Person@Example.com",
      locale: "nl",
      city: "Antwerpen",
      gender: "woman",
      ageConfirmed: true,
    });
  });

  it("throws the shared validation envelope with per-field issues", () => {
    try {
      pipe.transform({ email: "nope", locale: "de", ageConfirmed: false });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const body = (err as BadRequestException).getResponse() as {
        code: string;
        message: string;
        fields: Record<string, FieldIssue[]>;
      };
      expect(body.code).toBe("validation_failed");
      expect(Object.keys(body.fields).sort()).toEqual([
        "ageConfirmed",
        "city",
        "email",
        "gender",
        "locale",
      ]);
      expect(body.fields.email?.length).toBeGreaterThan(0);
      // Stable machine codes + primitives — the web translates these; the
      // English `message` is a logs-only fallback (audit F3).
      const emailIssue = body.fields.email?.[0];
      expect(emailIssue?.code).toBe("invalid_format");
      expect(emailIssue?.params?.format).toBe("email");
      expect(typeof emailIssue?.message).toBe("string");
    }
  });

  it("reports nested/pathed issues with dotted keys", () => {
    const nested = new ZodPipe(
      intakeRequestSchema.extend({ extra: intakeRequestSchema.shape.city }),
    );
    // `extra` missing → key "extra"
    try {
      nested.transform({
        email: "a@b.be",
        locale: "fr",
        city: "Luik",
        gender: "man",
        ageConfirmed: true,
      });
      throw new Error("should have thrown");
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as {
        fields: Record<string, FieldIssue[]>;
      };
      expect(Object.keys(body.fields)).toContain("extra");
      expect(body.fields.extra?.[0]?.code).toBe("invalid_type");
      expect(body.fields.extra?.[0]?.params?.expected).toBe("string");
    }
  });

  it("carries refine rule params and structured issue details on the wire", () => {
    const profile = new ZodPipe(profileUpdateSchema);

    // ageRangeMin > ageRangeMax (same PUT) → custom issue, field-pathed.
    try {
      profile.transform({ ageRangeMin: 40, ageRangeMax: 30 });
      throw new Error("should have thrown");
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as {
        fields: Record<string, FieldIssue[]>;
      };
      const issue = body.fields.ageRangeMin?.[0];
      expect(issue?.code).toBe("custom");
      expect(issue?.params?.rule).toBe("ageRangeOrder");
    }

    // Non-integer birth year → invalid_type with the expected type.
    try {
      profile.transform({ birthYear: 19.5 });
      throw new Error("should have thrown");
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as {
        fields: Record<string, FieldIssue[]>;
      };
      const issue = body.fields.birthYear?.[0];
      expect(issue?.code).toBe("invalid_type");
      expect(issue?.params?.expected).toBe("int");
    }

    // Too-short string → too_small with origin + minimum.
    try {
      profile.transform({ city: "x" });
      throw new Error("should have thrown");
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as {
        fields: Record<string, FieldIssue[]>;
      };
      const issue = body.fields.city?.[0];
      expect(issue?.code).toBe("too_small");
      expect(issue?.params?.origin).toBe("string");
      expect(issue?.params?.minimum).toBe(2);
    }
  });

  it("never leaks non-primitive params to the wire", () => {
    // Zod's enum/invalid_value issues carry a `values` array; the pipe
    // whitelists primitives only, so nothing structured reaches the client.
    const genderPipe = new ZodPipe(intakeRequestSchema.pick({ gender: true }));
    try {
      genderPipe.transform({ gender: 42 });
      throw new Error("should have thrown");
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as {
        fields: Record<string, FieldIssue[]>;
      };
      const issue = body.fields.gender?.[0];
      expect(issue?.code).toBe("invalid_value");
      // The structured `values` array must not ride along in params, and the
      // raw input must never leak. (The English `message` fallback may name
      // the options — it is logs-only, and enum options are not sensitive.)
      expect(JSON.stringify(issue?.params ?? {})).not.toContain("woman");
      expect(JSON.stringify(issue)).not.toContain('"input"');
      for (const value of Object.values(issue?.params ?? {})) {
        expect(["string", "number", "boolean"]).toContain(typeof value);
      }
    }
  });
});