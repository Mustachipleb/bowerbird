/**
 * Destructive-test-setup guard (audit P0-8).
 *
 * The integration suite and the browser e2e stack truncate/wipe their
 * database. A mis-set DATABASE_URL must therefore fail fast instead of
 * taking a real database with it: this refuses non-local hosts, URLs
 * without a database name, and obviously production-ish names.
 *
 * Lives in src/ (not test/) so the unit suite covers it; the only consumer
 * is test tooling (test/helpers/db.ts and the browser e2e bootstrap).
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/** Names containing these (as whole words) are never test databases. */
const PRODUCTIONISH = /(^|[^a-z])(prod|production|live|backup)([^a-z]|$)/i;

/** True when `connectionString` plausibly points at a local dev/test database. */
export function isTestDatabaseUrl(connectionStr: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(connectionStr);
  } catch {
    return false;
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) return false;
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (dbName.length === 0) return false;
  return !PRODUCTIONISH.test(dbName);
}

/**
 * Throws a readable error unless `connectionString` passes {@link
 * isTestDatabaseUrl}. Call before any TRUNCATE/DELETE-heavy setup.
 */
export function assertTestDatabaseUrl(connectionString: string): void {
  if (isTestDatabaseUrl(connectionString)) return;
  throw new Error(
    "Refusing to run destructive test setup: the database URL does not look like a " +
      "local dev/test database. Use a local Postgres (deploy/compose.dev.yml or the " +
      "CI service container) with a test/dev database name — never a production one.",
  );
}
