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
 * Validation failures carry per-field details so forms can highlight inputs
 * without re-implementing validation client-side.
 */
export const validationErrorSchema = errorResponseSchema.extend({
  code: z.literal("validation_failed"),
  fields: z.record(z.string(), z.array(z.string())),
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
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
