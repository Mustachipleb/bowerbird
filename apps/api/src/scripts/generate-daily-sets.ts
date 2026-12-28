/* eslint-disable no-console -- CLI/ops script: stdout is its user interface. */
import path from "node:path";
import process from "node:process";

import { ConfigService } from "@nestjs/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { Pool } from "pg";

import { loadEnv, type Env } from "../config/env.js";
import { MailService } from "../auth/mail.service.js";
import * as schema from "../db/schema.js";
import { ConversationsService } from "../conversations/conversations.service.js";
import { PgBossService } from "../jobs/pg-boss.service.js";
import { MemberDirectoryService } from "../members/member-directory.service.js";
import { PushService } from "../push/push.service.js";
import { brusselsDay } from "../matching/brussels-day.js";
import { DailySetsService } from "../matching/daily-sets.service.js";
import { RestingService } from "../matching/resting.service.js";
import { SafetyService } from "../trust/safety.service.js";

/**
 * Operator script (TODO P1-3): generate daily introduction sets for one
 * Europe/Brussels day — default today. The scheduled pg-boss job (04:00
 * Europe/Brussels) does this automatically; this script exists for
 * operators (backfills, verification after a deploy) and tests.
 *
 * Usage (after a build + migrations):
 *   node dist/scripts/generate-daily-sets.js [--day 2026-12-27]
 *
 * Idempotent: members that already have a set for the day are skipped, and
 * the unique viewer+candidate+day index rejects duplicates — re-running is
 * always safe, and a set that was shown is never reshuffled.
 */
export function parseArgs(argv: readonly string[]): { day: string | null } {
  const args: { day: string | null } = { day: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    switch (arg) {
      case "--day": {
        if (value === undefined) throw new Error("--day requires a value");
        const parsed = z.iso.date().safeParse(value.trim());
        if (!parsed.success) {
          throw new Error("--day requires an ISO date (YYYY-MM-DD)");
        }
        args.day = parsed.data;
        i += 1;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${arg ?? "(end)"}`);
    }
  }
  return args;
}

export async function generateDailySets(
  day: string | null,
): Promise<{ day: string; viewers: number; rows: number }> {
  const env = loadEnv();
  const resolvedDay = day ?? brusselsDay();
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const db = drizzle(pool, { schema });
    const config = new ConfigService<Env, true>(env);
    const members = new MemberDirectoryService(db);
    // The block gate (M5): generation reads the block pairs through
    // SafetyService; its conversation dependency is constructed the same
    // way the app module does (the script only reads blocks — generation
    // never closes conversations).
    const safety = new SafetyService(
      db,
      new ConversationsService(
        db,
        members,
        new MailService(config),
        new PushService(db, config),
        config,
        // Never started here (ready() is never called — the script only
        // reads blocks); constructed to mirror the app module's wiring.
        new PgBossService(config),
      ),
    );
    const service = new DailySetsService(db, config, members, safety, new RestingService(db));
    const result = await service.generateForDay(resolvedDay);
    console.log(
      `[generate-daily-sets] ${resolvedDay}: generated ${result.rows} introduction row(s) for ${result.viewers} member(s)`,
    );
    return { day: resolvedDay, ...result };
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;

if (isDirectRun) {
  generateDailySets(parseArgs(process.argv.slice(2)).day)
    .then(() => {
      process.exitCode = 0;
    })
    .catch((err: unknown) => {
      console.error("[generate-daily-sets] failed:", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
