/* eslint-disable no-console -- CLI/ops script: stdout is its user interface. */
import path from "node:path";
import process from "node:process";

import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";

import { loadEnv } from "../config/env.js";
import { isSupportedLocale } from "../config/locales.js";
import { auditLog, invites, users } from "../db/schema.js";
import { generateInviteCode } from "../invites/code.js";

/**
 * Admin seed (architecture §8, M1): the bootstrap path for the first
 * operators — there is no admin UI and no password anywhere.
 *
 * Usage (after a build + migrations):
 *   node dist/scripts/seed.js --email ops@example.org --age-confirmed \
 *     [--locale nl] [--genesis 120]
 *
 * - `--email`    creates the user (if missing) and sets role=admin. Sign-in
 *                happens via magic link only. Requires `--age-confirmed`.
 * - `--age-confirmed`
 *                explicit 18+ attestation for the `--email` account (Bowerbird
 *                is 18+ only, spec §3). A CLI has no checkbox, so the operator
 *                attests on the account's behalf — the seed refuses to create
 *                or promote a user without it (audit P0-9). Recorded in the
 *                audit_log entry. Genesis codes (no user) don't need it.
 * - `--genesis N` creates N genesis invite codes (spec §3.1: founders invite
 *                100–200 directly; these are not charged to any member's
 *                budget — created_by_id stays null). Codes are printed once.
 *
 * Every run writes an append-only audit_log entry (DSA record-keeping).
 */

interface SeedArgs {
  email: string | null;
  locale: "nl" | "fr" | "en";
  genesis: number;
  ageConfirmed: boolean;
}

export function parseArgs(argv: readonly string[]): SeedArgs {
  const args: SeedArgs = { email: null, locale: "nl", genesis: 0, ageConfirmed: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    switch (arg) {
      case "--email":
        if (value === undefined) throw new Error("--email requires a value");
        args.email = value.trim().toLowerCase();
        i += 1;
        break;
      case "--age-confirmed":
        args.ageConfirmed = true;
        break;
      case "--locale":
        if (value === undefined || !isSupportedLocale(value)) {
          throw new Error("--locale requires nl, fr or en");
        }
        args.locale = value;
        i += 1;
        break;
      case "--genesis": {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > 10_000) {
          throw new Error("--genesis requires an integer between 0 and 10000");
        }
        args.genesis = n;
        i += 1;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${arg ?? "(end)"}`);
    }
  }
  if (args.email !== null && !args.ageConfirmed) {
    throw new Error(
      `refusing to seed ${args.email} without an explicit 18+ attestation — ` +
        "pass --age-confirmed (Bowerbird is 18+ only; the operator attests on " +
        "the account's behalf, see the file header)",
    );
  }
  return args;
}

export async function seed(args: SeedArgs): Promise<{
  adminUserId: string | null;
  genesisCodes: string[];
}> {
  const env = loadEnv();
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const db = drizzle(pool, { schema: { users, invites, auditLog } });

  try {
    let adminUserId: string | null = null;

    if (args.email !== null) {
      const [existing] = await db.select().from(users).where(eq(users.email, args.email)).limit(1);
      if (existing !== undefined) {
        await db.update(users).set({ role: "admin" }).where(eq(users.id, existing.id));
        adminUserId = existing.id;
        console.log(`[seed] user ${args.email} already exists — promoted to admin`);
      } else {
        const [created] = await db
          .insert(users)
          .values({ email: args.email, locale: args.locale, role: "admin" })
          .returning();
        if (created === undefined) throw new Error("user insert returned no row");
        adminUserId = created.id;
        console.log(
          `[seed] created admin ${args.email} (locale ${args.locale}) — sign in via magic link`,
        );
      }

      await db.insert(auditLog).values({
        actorUserId: adminUserId,
        action: "admin.seed",
        targetType: "user",
        targetId: adminUserId,
        payload: { email: args.email, genesis: args.genesis, ageConfirmed: args.ageConfirmed },
      });
    }

    const genesisCodes: string[] = [];
    for (let i = 0; i < args.genesis; i += 1) {
      // Genesis codes: unbound (not charged to a member budget), 30-day
      // validity like every other code (spec §3.1).
      const expiresAt = new Date(Date.now() + env.INVITE_TTL_DAYS * 86_400_000);
      for (;;) {
        const code = generateInviteCode();
        const inserted = await db
          .insert(invites)
          .values({ code, createdById: null, expiresAt })
          .returning()
          .then(
            (rows) => rows,
            (err: unknown) => {
              if ((err as { code?: string }).code === "23505") return null; // collision
              throw err;
            },
          );
        if (inserted !== null && inserted.length > 0) {
          genesisCodes.push(code);
          break;
        }
      }
    }
    if (genesisCodes.length > 0) {
      console.log(
        `[seed] created ${genesisCodes.length} genesis invite codes (valid ${env.INVITE_TTL_DAYS} days):`,
      );
      for (const code of genesisCodes) console.log(`  ${code}`);
      console.log("[seed] store these somewhere safe — codes are single-use secrets.");
    }

    if (args.email === null && args.genesis === 0) {
      console.log(
        "[seed] nothing to do — pass --email <addr> and/or --genesis <n> (see --help in the file header)",
      );
    }

    return { adminUserId, genesisCodes };
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;

if (isDirectRun) {
  seed(parseArgs(process.argv.slice(2)))
    .then(() => {
      process.exitCode = 0;
    })
    .catch((err: unknown) => {
      console.error("[seed] failed:", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
