import { BadRequestException, type PipeTransform } from "@nestjs/common";

import { ErrorCodes, type ValidationErrorResponse } from "@bowerbird/contracts";

/**
 * Structurally-typed Zod schema (avoids fighting Zod's versioned generics).
 */
interface Parsable<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: readonly { path: ReadonlyArray<PropertyKey>; message: string }[] };
      };
}

/**
 * Validates request bodies/params/query with a Zod schema from
 * `packages/contracts` (architecture §4 conventions — Nest's built-in
 * ValidationPipe needs class-validator, which this project deliberately does
 * not use).
 *
 * Failure shape is the shared contract envelope:
 * `{ code: "validation_failed", message, fields: { "<path>": [msgs] } }` so
 * forms can highlight inputs without re-implementing validation.
 *
 * Used per-route: `@Body(new ZodPipe(intakeRequestSchema))`.
 */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: Parsable<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const fields: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.map(String).join(".") || "_";
        (fields[key] ??= []).push(issue.message);
      }
      const body: ValidationErrorResponse = {
        code: ErrorCodes.VALIDATION_FAILED,
        message: "Validation failed",
        fields,
      };
      throw new BadRequestException(body);
    }
    return result.data;
  }
}
