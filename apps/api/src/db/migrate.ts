/* eslint-disable no-console -- CLI/ops script: stdout is its user interface. */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { loadEnv } from "../config/env.js";

/**
 * Programmatic migration runner (no drizzle-kit dependency at runtime).
 *
 * Used by:
 * - `pnpm --filter @bowerbird/api db:migrate` (local dev, after build),
 * - the deploy workflow's one-shot migration job,
 * - integration-test bootstrap.
 *
 * Migration SQL lives in `apps/api/migrations/` (generated, committed); this
 * file resolves it relative to its own location so it works from both
 * `src/` (tests) and `dist/` (runtime image).
 */
export async function runMigrations(): Promise<void> {
  const env = loadEnv();
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const db = drizzle(pool);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const migrationsFolder = path.resolve(here, "../../migrations");
  try {
    await migrate(db, { migrationsFolder });
    console.log(`[db] migrations applied from ${migrationsFolder}`);
  } finally {
    await pool.end();
  }
}

// Direct invocation: `node dist/db/migrate.js` (or via ts-jest in tests).
const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;

if (isDirectRun) {
  runMigrations().catch((err: unknown) => {
    console.error("[db] migration failed:", err);
    process.exitCode = 1;
  });
}
