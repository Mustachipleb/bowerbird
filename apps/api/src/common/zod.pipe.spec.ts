import { BadRequestException } from "@nestjs/common";
import { intakeRequestSchema } from "@bowerbird/contracts";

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

  it("throws the shared validation envelope with per-field messages", () => {
    try {
      pipe.transform({ email: "nope", locale: "de", ageConfirmed: false });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const body = (err as BadRequestException).getResponse() as {
        code: string;
        fields: Record<string, string[]>;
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
        fields: Record<string, string[]>;
      };
      expect(Object.keys(body.fields)).toContain("extra");
    }
  });
});
