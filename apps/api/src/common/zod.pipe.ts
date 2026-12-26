import { BadRequestException, type PipeTransform } from "@nestjs/common";

import {
  ErrorCodes,
  type FieldIssue,
  type ValidationErrorResponse,
} from "@bowerbird/contracts";

/**
 * Structurally-typed Zod schema (avoids fighting Zod's versioned generics).
 * Issues are typed loosely: the pipe only reads `code`/`message`/`path` plus
 * a whitelist of structured detail fields (read defensively in
 * `toFieldIssue`), so it does not depend on Zod's issue-union internals.
 */
interface ParsableIssue {
  code: string;
  message: string;
  path: ReadonlyArray<PropertyKey>;
  params?: Record<string, unknown>;
}

interface Parsable<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: readonly ParsableIssue[] } };
}

/**
 * Structured issue fields that become wire `params` (primitives only — Zod
 * puts them on the issue itself: `invalid_type.expected`, `too_small.minimum`,
 * `invalid_string.format`, …). Custom issues (refines) additionally carry
 * explicit `params` — stable `rule` codes the web translates.
 */
const ISSUE_PARAM_KEYS = [
  "expected",
  "origin",
  "minimum",
  "maximum",
  "inclusive",
  "exact",
  "format",
  "validation",
  "remainder",
] as const;

function toFieldIssue(issue: ParsableIssue): FieldIssue {
  // Detail fields (expected/minimum/format/…) live on the issue itself in
  // Zod 4; read them defensively rather than depending on the issue-union
  // internals.
  const detail = issue as unknown as Record<string, unknown>;
  const params: Record<string, string | number | boolean> = {};
  for (const key of ISSUE_PARAM_KEYS) {
    const value = detail[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      params[key] = value;
    }
  }
  if (typeof issue.params === "object" && issue.params !== null) {
    for (const [key, value] of Object.entries(issue.params)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        params[key] = value;
      }
    }
  }
  return {
    code: issue.code,
    message: issue.message,
    ...(Object.keys(params).length > 0 ? { params } : {}),
  };
}

/**
 * Validates request bodies/params/query with a Zod schema from
 * `packages/contracts` (architecture §4 conventions — Nest's built-in
 * ValidationPipe needs class-validator, which this project deliberately does
 * not use).
 *
 * Failure shape is the shared contract envelope:
 * `{ code: "validation_failed", message, fields: { "<path>": [FieldIssue] } }`
 * so forms can highlight inputs without re-implementing validation. Each
 * FieldIssue carries a stable machine `code` (+ primitive `params`) the web
 * translates in nl/fr/en; the English `message` is a logs-only fallback
 * (audit F3).
 *
 * Used per-route: `@Body(new ZodPipe(intakeRequestSchema))`.
 */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: Parsable<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const fields: Record<string, FieldIssue[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.map(String).join(".") || "_";
        (fields[key] ??= []).push(toFieldIssue(issue));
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