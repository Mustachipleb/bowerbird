import {
  BadRequestException,
  HttpException,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";

import { ErrorEnvelopeFilter } from "./error-envelope.filter.js";

/**
 * The global error-envelope filter (architecture §4): throw-site envelopes
 * pass through untouched; framework-generated errors are normalized to
 * `{ code, message }` — the shape packages/contracts promises.
 */

interface FakeResponse {
  status(code: number): FakeResponse;
  json(body: unknown): void;
  statusCode: number | undefined;
  body: unknown;
}

function fakeHost(): { host: ArgumentsHost; response: FakeResponse } {
  const response: FakeResponse = {
    statusCode: undefined,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

function run(exception: HttpException): { status: number | undefined; body: unknown } {
  const { host, response } = fakeHost();
  new ErrorEnvelopeFilter().catch(exception, host);
  return { status: response.statusCode, body: response.body };
}

describe("ErrorEnvelopeFilter", () => {
  it("passes throw-site envelopes through untouched (fields and all)", () => {
    const envelope = {
      code: "validation_failed",
      message: "Validation failed",
      fields: { attraction: ["Attraction options must be unique"] },
    };
    const { status, body } = run(new BadRequestException(envelope));
    expect(status).toBe(400);
    expect(body).toEqual(envelope);
  });

  it("normalizes string-bodied exceptions to { code, message }", () => {
    const { status, body } = run(new NotFoundException("Photo not found"));
    expect(status).toBe(404);
    expect(body).toEqual({ code: "not_found", message: "Photo not found" });
  });

  it("normalizes the default { statusCode, message, error } shape and drops the extras", () => {
    // What multer's LIMIT_FILE_SIZE becomes after the platform adapter's
    // transformation: PayloadTooLargeException("File too large").
    const { status, body } = run(new PayloadTooLargeException("File too large"));
    expect(status).toBe(413);
    expect(body).toEqual({ code: "payload_too_large", message: "File too large" });
    expect(body).not.toHaveProperty("statusCode");
    expect(body).not.toHaveProperty("error");
  });

  it("maps known statuses to stable codes", () => {
    expect(run(new HttpException("x", 400)).body).toEqual({
      code: "validation_failed",
      message: "x",
    });
    expect(run(new HttpException("x", 401)).body).toMatchObject({ code: "unauthorized" });
    expect(run(new HttpException("x", 403)).body).toMatchObject({ code: "forbidden" });
    expect(run(new HttpException("x", 409)).body).toMatchObject({ code: "conflict" });
    expect(run(new HttpException("x", 410)).body).toMatchObject({ code: "gone" });
    expect(run(new HttpException("x", 415)).body).toMatchObject({
      code: "unsupported_media_type",
    });
    expect(run(new HttpException("x", 429)).body).toMatchObject({ code: "rate_limited" });
  });

  it("falls back sensibly for unmapped statuses", () => {
    expect(run(new HttpException("x", 418)).body).toMatchObject({ code: "request_failed" });
    expect(run(new HttpException("x", 500)).body).toMatchObject({ code: "internal_error" });
  });

  it("never leaks internals: object bodies without a message get a generic one", () => {
    const { body } = run(new HttpException({ detail: "SELECT * FROM users" }, 500));
    expect(body).toEqual({ code: "internal_error", message: "Request failed" });
  });
});
