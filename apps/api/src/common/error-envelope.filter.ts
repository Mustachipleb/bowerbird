import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";

import { ErrorCodes } from "@bowerbird/contracts";

import { redactText } from "./redact.js";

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
 *
 * `@Catch()` (no argument) also catches non-`HttpException` errors — plain
 * `throw new Error(...)` from storage I/O, DB driver failures, or defensive
 * throw sites. Those are server faults: a uniform 500 `internal_error`
 * envelope with **no internals** (the error message could contain SQL, file
 * paths or personal data), logged server-side with the stack for diagnosis.
 */
@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorEnvelopeFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (isEnvelope(body)) {
        response.status(status).json(body);
        return;
      }
      response.status(status).json({
        code: codeForStatus(status),
        message: messageFor(body),
      });
      return;
    }

    // Non-HttpException: uniform 500 envelope, internals stay server-side.
    // The stack/message can still quote user data (SQL with a parameter,
    // mailer errors naming a recipient) — redact before it reaches a log.
    this.logger.error(redactText(formatError(exception)));
    response.status(500).json({
      code: "internal_error",
      message: "Internal server error",
    });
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
  413: ErrorCodes.PAYLOAD_TOO_LARGE,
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

/** Server-side log text for unhandled errors (never sent to clients). */
function formatError(exception: unknown): string {
  if (exception instanceof Error) {
    const stack = exception.stack ?? "";
    return `${exception.name}: ${exception.message}${stack.length > 0 ? `\n${stack}` : ""}`;
  }
  return `Non-Error exception thrown: ${String(exception)}`;
}