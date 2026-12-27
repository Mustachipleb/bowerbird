import { describe, expect, it } from "@jest/globals";

import { assertTestDatabaseUrl, isTestDatabaseUrl } from "./test-db-guard.js";

/**
 * The destructive-setup guard (audit P0-8): the integration/e2e suites
 * truncate their database, so an obviously-wrong DATABASE_URL must fail
 * fast instead of wiping a real one.
 */

describe("isTestDatabaseUrl", () => {
  it("accepts local dev/test databases", () => {
    expect(isTestDatabaseUrl("postgresql://bowerbird:bowerbird@localhost:5432/bowerbird")).toBe(
      true,
    );
    expect(isTestDatabaseUrl("postgresql://u:p@127.0.0.1:5432/bowerbird_test")).toBe(true);
    expect(isTestDatabaseUrl("postgresql://u:p@127.0.0.1:5433/bowerbird_e2e")).toBe(true);
    // IPv6 loopback in bracket form.
    expect(isTestDatabaseUrl("postgresql://u:p@[::1]:5432/bowerbird")).toBe(true);
  });

  it("refuses non-local hosts (a stray remote URL is never a test DB)", () => {
    expect(isTestDatabaseUrl("postgresql://u:p@db.example.org:5432/bowerbird")).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u:p@10.0.0.4:5432/bowerbird")).toBe(false);
  });

  it("refuses obviously production-ish database names, even locally", () => {
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/production")).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/bowerbird_prod")).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/prod_main")).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/live")).toBe(false);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/backup_2026")).toBe(false);
  });

  it("does not fire on ordinary names that merely contain the words", () => {
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/delivery")).toBe(true);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/prodigy_test")).toBe(true);
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/livejournal_dev")).toBe(true);
  });

  it("refuses URLs without a database name, or that are not URLs at all", () => {
    expect(isTestDatabaseUrl("postgresql://u:p@localhost:5432/")).toBe(false);
    expect(isTestDatabaseUrl("not a url")).toBe(false);
    expect(isTestDatabaseUrl("")).toBe(false);
  });
});

describe("assertTestDatabaseUrl", () => {
  it("passes through valid test URLs", () => {
    expect(() =>
      assertTestDatabaseUrl("postgresql://bowerbird:bowerbird@localhost:5432/bowerbird"),
    ).not.toThrow();
  });

  it("throws a readable refusal otherwise", () => {
    expect(() => assertTestDatabaseUrl("postgresql://u:p@db.prod.internal:5432/bowerbird")).toThrow(
      /Refusing to run destructive test setup/,
    );
  });
});
