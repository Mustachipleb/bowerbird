import { createHash, randomBytes } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, count, eq, gt, isNull } from "drizzle-orm";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { sessions, users, webauthnCredentials, type User } from "../db/schema.js";

/**
 * Postgres-backed sessions (architecture §4): an opaque random token in an
 * httpOnly cookie; only its SHA-256 hash is stored, so a database leak does
 * not hand over usable sessions. No passwords exist anywhere in the system.
 */

/** Fresh 256-bit token, base64url — URL/cookie-safe. */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Deterministic hash of a token for storage/comparison. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

@Injectable()
export class SessionsService {
  private readonly ttlDays: number;
  private readonly secureCookies: boolean;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.ttlDays = config.get("SESSION_TTL_DAYS", { infer: true });
    this.secureCookies = config.get("NODE_ENV", { infer: true }) === "production";
  }

  /** Create a session row; returns the plaintext token (only time it exists). */
  async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + this.ttlDays * 86_400_000);
    await this.db.insert(sessions).values({
      userId,
      tokenHash: hashToken(token),
      expiresAt,
    });
    return { token, expiresAt };
  }

  /**
   * Resolve a token to its user, or null when unknown/expired. The user
   * must be active: soft-deleted (erasure) and suspended/banned members
   * (M5 moderation markers) never validate — revoking access is blocking
   * validation here AND deleting the member's session rows when the
   * marker is set (belt and braces; either alone holds).
   */
  async validateToken(token: string): Promise<User | null> {
    const rows = await this.db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          gt(sessions.expiresAt, new Date()),
          isNull(users.deletedAt),
          isNull(users.suspendedAt),
          isNull(users.bannedAt),
        ),
      )
      .limit(1);
    return rows[0]?.user ?? null;
  }

  /** Delete a session (logout). Idempotent. */
  async destroy(token: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }

  /** Cookie flags for the session cookie (SameSite=Lax + httpOnly + Secure). */
  cookieOptions(): SessionCookieOptions {
    return {
      httpOnly: true,
      secure: this.secureCookies,
      sameSite: "lax",
      path: "/",
      maxAge: this.ttlDays * 86_400_000,
    };
  }

  /** Number of registered passkeys — shown on the account page, never a metric. */
  async countPasskeys(userId: string): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, userId));
    return rows[0]?.value ?? 0;
  }
}
