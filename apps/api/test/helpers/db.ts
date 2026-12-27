import { Pool } from "pg";

import { DEV_DATABASE_URL_DEFAULT } from "../../src/config/env.js";
import { assertTestDatabaseUrl } from "../../src/config/test-db-guard.js";
import { runMigrations } from "../../src/db/migrate.js";

/**
 * Integration-test database bootstrap:
 * 1. apply migrations (idempotent — drizzle tracks applied files),
 * 2. truncate all domain tables so every run starts from an empty database.
 *
 * WARNING: this truncates whatever database DATABASE_URL points at. The
 * guard above (src/config/test-db-guard.ts, unit-tested) refuses non-local
 * hosts and obviously production-ish names; use a dev/test database (the
 * default is the compose.dev.yml Postgres), never a real one.
 *
 * Note: test env (MAIL_MODE etc.) is set by test/setup-test-env.ts — see its
 * header for why it cannot be set here.
 */
export async function prepareDatabase(): Promise<void> {
  assertTestDatabaseUrl(process.env.DATABASE_URL ?? DEV_DATABASE_URL_DEFAULT);
  await runMigrations();

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL ?? DEV_DATABASE_URL_DEFAULT,
  });
  try {
    await pool.query(
      `TRUNCATE TABLE
         audit_log, intake_requests, webauthn_credentials, magic_links, sessions, invites,
         daily_introductions, interests, matches,
         messages, conversations, notification_preferences, push_subscriptions,
         appeals, reports, blocks,
         photos, profiles, users
       RESTART IDENTITY CASCADE`,
    );
  } finally {
    await pool.end();
  }
}

/** A pool for test fixtures/assertions (caller ends it). */
export function testPool(): Pool {
  return new Pool({
    connectionString: process.env.DATABASE_URL ?? DEV_DATABASE_URL_DEFAULT,
  });
}
