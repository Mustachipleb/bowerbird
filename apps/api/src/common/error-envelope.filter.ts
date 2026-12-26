import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";

import { ErrorCodes } from "@bowerbird/contracts";

/**
 * The error envelope, everywhere (architecture §4): every non-2xx response
 * carries `{ code, message }` — the shape `packages/contracts` promises and
 * the web client branches on.
 *
 * Throw sites that build their own envelope (ZodPipe, guards, services) pass
 * through untouched — `fields` and all. What this normalizes are the
 * framework-generated errors that bypass throw-site envelopes: multer's
 * upload limits (transformed into HttpExceptions by the platform adapter),
 * throttler's 429, body-parser's 400, and any `new HttpException("…")`
 * without an envelope. The default `{ statusCode, message, error }` shape is
 * replaced with `{ code, message }`; `statusCode`/`error` are dropped so no
 * response leaks two sources of truth for the same failure.
 */
@Catch(HttpException)
export class ErrorEnvelopeFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const body = exception.getResponse();

    if (isEnvelope(body)) {
      response.status(status).json(body);
      return;
    }
    response.status(status).json({ code: codeForStatus(status), message: messageFor(body) });
  }
}

/** True for throw-site envelopes: `{ code: string, message: string, … }`. */
function isEnvelope(body: unknown): body is Record<string, unknown> {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).code === "string" &&
    typeof (body as Record<string, unknown>).message === "string"
  );
}

/** Stable machine-readable code per status; the registry is open-ended. */
const CODE_BY_STATUS: Record<number, string> = {
  400: ErrorCodes.VALIDATION_FAILED,
  401: ErrorCodes.UNAUTHORIZED,
  403: ErrorCodes.FORBIDDEN,
  404: ErrorCodes.NOT_FOUND,
  405: "method_not_allowed",
  409: ErrorCodes.CONFLICT,
  410: ErrorCodes.GONE,
  413: "payload_too_large",
  415: "unsupported_media_type",
  429: ErrorCodes.RATE_LIMITED,
};

function codeForStatus(status: number): string {
  const mapped = CODE_BY_STATUS[status];
  if (mapped !== undefined) return mapped;
  return status >= 500 ? "internal_error" : "request_failed";
}

/** Human-readable message from a string or `{ message }` body; never internals. */
function messageFor(body: unknown): string {
  if (typeof body === "string" && body.length > 0) return body;
  if (
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).message === "string"
  ) {
    return (body as Record<string, unknown>).message as string;
  }
  return "Request failed";
}
