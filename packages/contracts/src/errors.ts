import { z } from "zod";

/**
 * Standard error envelope for every non-2xx response.
 *
 * `code` is a stable machine-readable identifier (safe to branch on in the
 * UI); `message` is human-readable and localized server-side where possible.
 * Never leak internals (stack traces, SQL) to clients.
 */
export const errorResponseSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/**
 * One field-level validation issue.
 *
 * `code` is a stable machine-readable identifier (Zod's issue codes, plus
 * explicit `rule` params on custom refines); `params` carries the primitive
 * details that fill localized templates (minimum/maximum/origin/format/…).
 * `message` is the English fallback — for logs and debugging only. The web
 * translates `code`/`params` in nl/fr/en and must never render raw server
 * text (audit F3).
 */
export const fieldIssueSchema = z.object({
  code: z.string(),
  message: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type FieldIssue = z.infer<typeof fieldIssueSchema>;

/**
 * Validation failures carry per-field details so forms can highlight inputs
 * without re-implementing validation client-side.
 */
export const validationErrorSchema = errorResponseSchema.extend({
  code: z.literal("validation_failed"),
  fields: z.record(z.string(), z.array(fieldIssueSchema)),
});

export type ValidationErrorResponse = z.infer<typeof validationErrorSchema>;

/** Known error codes used across the API (kept open-ended on purpose). */
export const ErrorCodes = {
  VALIDATION_FAILED: "validation_failed",
  UNAUTHORIZED: "unauthorized",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "not_found",
  GONE: "gone",
  CONFLICT: "conflict",
  RATE_LIMITED: "rate_limited",
  ORIGIN_REJECTED: "origin_rejected",
  /** Oversized payload — multer's limit and the photo pipeline share it (F4). */
  PAYLOAD_TOO_LARGE: "payload_too_large",
  /** Storage backend unavailable; retrying the operation is safe (F4). */
  STORAGE_UNAVAILABLE: "storage_unavailable",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
