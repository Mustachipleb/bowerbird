/* eslint-disable no-console -- CLI/ops script: stdout is its user interface. */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PgTable } from "drizzle-orm/pg-core";

import * as schema from "../db/schema.js";

/**
 * Restore verification (deploy/backup, TODO P4-5): proves a restored
 * Postgres database is readable **through the app's own data layer** —
 * the same drizzle client and schema the API uses — and that every photo
 * row's storage key has its bytes on disk under the photos directory.
 *
 * This is the "verify app reads restored data" step of the local restore
 * drill (`deploy/backup/restore-drill.sh`). Read-only: it counts every
 * table and stat()s photo files; nothing is written.
 *
 * Usage (after a build):
 *   node dist/scripts/verify-restore.js \
 *     --database-url postgresql://user:pass@localhost:5432/db \
 *     [--photos-dir /path/to/restored/photos]
 *
 * Exit code 0 = restore verified; 1 = a table is missing/unreadable or a
 * photo file is missing (the drill then fails loudly).
 *
 * Note on `--photos-dir`: the DB↔disk join is a PRODUCTION check (there,
 * every photos row's bytes live in the backed-up volume). In dev the
 * integration/e2e suites create photo rows whose files live outside the
 * backup volume (e.g. apps/e2e/test-output/), so the local drill
 * (deploy/backup/restore-drill.sh) verifies the photo byte round-trip
 * separately instead of passing --photos-dir here.
 */

export interface RestoreVerifyArgs {
  databaseUrl: string | null;
  photosDir: string | null;
}

export function parseArgs(argv: readonly string[]): RestoreVerifyArgs {
  const args: RestoreVerifyArgs = { databaseUrl: null, photosDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    switch (arg) {
      case "--database-url":
        if (value === undefined) throw new Error("--database-url requires a value");
        args.databaseUrl = value.trim();
        i += 1;
        break;
      case "--photos-dir":
        if (value === undefined) throw new Error("--photos-dir requires a value");
        args.photosDir = value.trim();
        i += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg ?? "(end)"}`);
    }
  }
  return args;
}

/**
 * Pure helper (unit-tested): given the storage keys from the photos table,
 * a directory, and an injectable existence check, return the keys whose
 * files are missing. `existsSync` is injectable so tests need no disk.
 */
export function findMissingPhotos(
  storageKeys: readonly string[],
  photosDir: string,
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): string[] {
  const missing: string[] = [];
  for (const key of storageKeys) {
    if (!exists(path.join(photosDir, key))) missing.push(key);
  }
  return missing;
}

export interface RestoreReport {
  tables: Array<{ table: string; rows: number }>;
  photos: { checked: number; missing: string[] } | null;
}

/** Count every schema table through drizzle; throws if one is unreadable. */
export async function verifyRestore(
  databaseUrl: string,
  photosDir: string | null,
): Promise<RestoreReport> {
  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });
  try {
    const tables: Array<{ table: string; rows: number }> = [];
    // Runtime values of the schema module are exactly the pgTables (the
    // type-only exports vanish at compile time).
    for (const [name, table] of Object.entries(schema) as Array<[string, PgTable]>) {
      const [row] = await db.select({ n: count() }).from(table);
      tables.push({ table: name, rows: Number(row?.n ?? 0) });
    }

    let photos: RestoreReport["photos"] = null;
    if (photosDir !== null) {
      const rows = await db.select({ storageKey: schema.photos.storageKey }).from(schema.photos);
      const missing = findMissingPhotos(
        rows.map((r) => r.storageKey),
        photosDir,
      );
      photos = { checked: rows.length, missing };
    }

    return { tables, photos };
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;

if (isDirectRun) {
  (async () => {
    const args = parseArgs(process.argv.slice(2));
    if (args.databaseUrl === null) {
      console.error("[verify-restore] --database-url is required (see the file header)");
      process.exit(1);
    }
    const report = await verifyRestore(args.databaseUrl, args.photosDir);

    console.log("[verify-restore] table row counts (read through the app's drizzle client):");
    for (const { table, rows } of report.tables) {
      console.log(`  ${table.padEnd(24)} ${rows}`);
    }
    if (report.photos === null) {
      console.log("[verify-restore] photos: skipped (no --photos-dir given)");
    } else if (report.photos.missing.length === 0) {
      console.log(`[verify-restore] photos: ${report.photos.checked} rows, all files present`);
    } else {
      console.error(
        `[verify-restore] photos: ${report.photos.missing.length} of ${report.photos.checked} files MISSING:`,
      );
      for (const key of report.photos.missing) console.error(`  ${key}`);
      process.exit(1);
    }
    console.log("[verify-restore] OK — restored database is readable by the app");
    process.exitCode = 0;
  })().catch((err: unknown) => {
    console.error(
      "[verify-restore] FAILED:",
      err instanceof Error ? err.message : JSON.stringify(err),
    );
    process.exit(1);
  });
}