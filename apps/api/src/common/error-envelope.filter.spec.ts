import {
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";
import { jest } from "@jest/globals";

import { errorResponseSchema } from "@bowerbird/contracts";

import { ErrorEnvelopeFilter } from "./error-envelope.filter.js";

/**
 * The global error-envelope filter (architecture §4): throw-site envelopes
 * pass through untouched; framework-generated errors are normalized to
 * `{ code, message }` — the shape packages/contracts promises. Non-
 * `HttpException` errors (plain `Error`s from storage/DB/etc.) get a uniform
 * 500 envelope with no internals (audit F2).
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

function run(exception: unknown): { status: number | undefined; body: unknown } {
  const { host, response } = fakeHost();
  new ErrorEnvelopeFilter().catch(exception, host);
  return { status: response.statusCode, body: response.body };
}

beforeEach(() => {
  // Keep the server-side diagnostic log out of the test output; the
  // no-internals assertion below is the actual contract.
  jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("ErrorEnvelopeFilter", () => {
  it("passes throw-site envelopes through untouched (fields and all)", () => {
    const envelope = {
      code: "validation_failed",
      message: "Validation failed",
      fields: {
        attraction: [
          {
            code: "custom",
            message: "Attraction options must be unique",
            params: { rule: "attractionUnique" },
          },
        ],
      },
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

  // --- audit F2: non-HttpException errors are covered too ------------------

  it("normalizes a plain thrown Error to a 500 internal_error envelope", () => {
    const { status, body } = run(new Error("disk on fire"));
    expect(status).toBe(500);
    expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
  });

  it("never leaks internals from a plain Error (SQL, paths, PII stay server-side)", () => {
    const sqlError = new Error(
      'failed query: insert into photos (owner_email) values (\'test@example.org\') at /var/data/photos/x.jpg',
    );
    const { body } = run(sqlError);
    expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("example.org");
    expect(serialized).not.toContain("/var/data");
    expect(serialized).not.toContain("insert");
  });

  it("normalizes a storage/DB-style failure object without Error semantics", () => {
    const { status, body } = run({ code: "EACCES", errno: -13 });
    expect(status).toBe(500);
    expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
  });

  it("redacts the diagnostic log line — messages can quote emails and tokens (audit F8)", () => {
    const errorSpy = jest.spyOn(Logger.prototype, "error");
    run(
      new Error(
        "insert into users (email) values ('jane@example.org') failed while signing ?token=secrettoken123",
      ),
    );
    const logged = String(errorSpy.mock.calls[0]?.[0]);
    expect(logged).toContain("[redacted-email]");
    expect(logged).toContain("token=[redacted]");
    expect(logged).not.toContain("jane@example.org");
    expect(logged).not.toContain("secrettoken123");
  });

  it("normalizes a non-Error primitive throw", () => {
    const { status, body } = run("boom");
    expect(status).toBe(500);
    expect(body).toEqual({ code: "internal_error", message: "Internal server error" });
  });

  it("every error shape safe-parses with the contracts errorResponseSchema", () => {
    const bodies: unknown[] = [
      run(
        new BadRequestException({
          code: "validation_failed",
          message: "Validation failed",
          fields: {},
        }),
      ).body,
      run(new NotFoundException("Photo not found")).body,
      run(new PayloadTooLargeException("File too large")).body,
      run(new Error("boom")).body,
      run({ code: "EACCES" }).body,
      run(new HttpException({ detail: "internal" }, 500)).body,
    ];
    for (const body of bodies) {
      const parsed = errorResponseSchema.safeParse(body);
      expect(parsed.success).toBe(true);
      // The wire body itself carries no Nest default fields (statusCode/error)
      // alongside the envelope — Zod would silently strip them otherwise.
      const keys = Object.keys(body as Record<string, unknown>);
      expect(keys).not.toContain("statusCode");
      expect(keys).not.toContain("error");
      expect(keys).toContain("code");
      expect(keys).toContain("message");
    }
  });
});