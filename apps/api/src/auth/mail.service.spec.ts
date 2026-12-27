import { Logger, type LoggerService } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { Env } from "../config/env.js";
import { MailService } from "./mail.service.js";

/**
 * Mail logging contract (audit F8): the privacy posture forbids personal
 * data in logs. Recipient addresses never appear in log lines (memory or
 * SMTP mode), and delivery failures — whose error messages quote the
 * recipient — are redacted before they are logged, then rethrown so the
 * caller still sees the failure.
 */

/** Capture everything the Nest Logger would emit, as strings. */
let lines: string[] = [];
const capture: LoggerService = {
  log: (msg: unknown) => lines.push(typeof msg === "string" ? msg : JSON.stringify(msg)),
  error: (msg: unknown) => lines.push(typeof msg === "string" ? msg : JSON.stringify(msg)),
  warn: (msg: unknown) => lines.push(typeof msg === "string" ? msg : JSON.stringify(msg)),
  debug: (msg: unknown) => lines.push(typeof msg === "string" ? msg : JSON.stringify(msg)),
  verbose: (msg: unknown) => lines.push(typeof msg === "string" ? msg : JSON.stringify(msg)),
};

const RECIPIENT = "jane.doe@example.org";
const MAGIC_URL = "https://app.example.org/auth/magic?token=secrettoken123";

function stubConfig(overrides: Record<string, unknown> = {}): ConfigService<Env, true> {
  const values: Record<string, unknown> = {
    MAIL_MODE: "memory",
    MAGIC_LINK_TTL_MINUTES: 15,
    SMTP_FROM: "bowerbird@example.org",
    SMTP_HOST: "localhost",
    SMTP_PORT: 1025,
    ...overrides,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService<Env, true>;
}

/** Replace the private transporter with a stub (delivery-failure tests). */
function setTransporter(service: MailService, transporter: unknown): void {
  (service as unknown as { transporter: unknown }).transporter = transporter;
}

beforeEach(() => {
  lines = [];
  Logger.overrideLogger(capture);
});

afterEach(() => {
  // false => logging disabled again (no console noise from other tests).
  Logger.overrideLogger(false);
});

describe("MailService logging", () => {
  it("starts in memory mode without throwing and warns about capture", () => {
    const service = new MailService(stubConfig());
    expect(() => service.onModuleInit()).not.toThrow();
    expect(lines.some((line) => line.includes("MAIL_MODE=memory"))).toBe(true);
  });

  it("starts in SMTP mode without throwing (transport is lazy — no connection)", () => {
    const service = new MailService(
      stubConfig({ MAIL_MODE: "smtp", SMTP_USER: undefined, SMTP_PASSWORD: undefined }),
    );
    expect(() => service.onModuleInit()).not.toThrow();
  });

  it("memory mode: never logs the recipient or the magic-link token", async () => {
    const service = new MailService(stubConfig());
    service.onModuleInit();
    await service.sendMagicLink({
      to: RECIPIENT,
      locale: "nl",
      url: MAGIC_URL,
      kind: "signup",
    });

    // The email is captured for the caller…
    const captured = service.getCaptured();
    expect(captured).toHaveLength(1);
    expect(captured[0]?.to).toBe(RECIPIENT);
    // …but no log line quotes the recipient or the secret URL param.
    for (const line of lines) {
      expect(line).not.toContain(RECIPIENT);
      expect(line).not.toContain("secrettoken123");
      expect(line).not.toContain("jane.doe");
    }
    expect(lines.some((line) => line.includes("magic link (signup) captured"))).toBe(true);
  });

  it("SMTP success: logs that the mail went out — without the recipient", async () => {
    const sendMail = jest.fn(async () => ({ messageId: "x" }));
    const service = new MailService(stubConfig({ MAIL_MODE: "smtp" }));
    service.onModuleInit();
    setTransporter(service, { sendMail });

    await service.sendMagicLink({ to: RECIPIENT, locale: "fr", url: MAGIC_URL, kind: "login" });

    expect(sendMail).toHaveBeenCalledTimes(1);
    for (const line of lines) {
      expect(line).not.toContain(RECIPIENT);
      expect(line).not.toContain("secrettoken123");
    }
    expect(lines.some((line) => line.includes("magic link (login) sent"))).toBe(true);
  });

  it("SMTP failure: logs a redacted error (nodemailer quotes the recipient) and rethrows", async () => {
    // Nodemailer delivery failures include the recipient in their message.
    const failure = new Error(
      `Invalid recipient: <${RECIPIENT}> — 550 no such user (sending to ${RECIPIENT})`,
    );
    const sendMail = jest.fn(async () => {
      throw failure;
    });
    const service = new MailService(stubConfig({ MAIL_MODE: "smtp" }));
    service.onModuleInit();
    setTransporter(service, { sendMail });

    await expect(
      service.sendMagicLink({ to: RECIPIENT, locale: "en", url: MAGIC_URL, kind: "signup" }),
    ).rejects.toBe(failure); // the caller still sees the failure

    const errorLine = lines.find((line) => line.includes("[redacted-email]"));
    expect(errorLine).toBeDefined();
    for (const line of lines) {
      expect(line).not.toContain(RECIPIENT);
      expect(line).not.toContain("jane.doe");
    }
  });
});