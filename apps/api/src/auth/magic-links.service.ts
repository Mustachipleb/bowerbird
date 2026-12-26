import { createHash, randomBytes } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq, isNull } from "drizzle-orm";

import type { Locale } from "@bowerbird/contracts";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { invites, magicLinks, users, type User } from "../db/schema.js";

/**
 * Magic links (architecture §4): single-use, short-lived (default 15 min),
 * stored as SHA-256 hashes — the plaintext token exists only inside the
 * emailed URL.
 *
 * Two purposes:
 * - "login": existing member signs in (email must already exist; the API
 *   never reveals whether it did).
 * - "create_account": issued during invite redemption. The account is
 *   created — and the invite marked redeemed, bound to the inviter — only
 *   when the link is consumed, atomically in one transaction (spec §3.1).
 */

export type MagicLinkPurpose = "login" | "create_account";

/** All consume failures collapse to one generic error — no enumeration. */
export class MagicLinkInvalidError extends Error {
  constructor() {
    super("Magic link is invalid, expired or already used");
    this.name = "MagicLinkInvalidError";
  }
}

export interface ConsumedMagicLink {
  user: User;
  /** True when this consumption created the account (invite redemption). */
  isNewAccount: boolean;
  locale: Locale;
}

@Injectable()
export class MagicLinksService {
  private readonly ttlMinutes: number;
  private readonly webAppUrl: string;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.ttlMinutes = config.get("MAGIC_LINK_TTL_MINUTES", { infer: true });
    this.webAppUrl = config.get("WEB_APP_URL", { infer: true });
  }

  /** Issue a link; returns the plaintext token (goes into the email only). */
  async issue(params: {
    purpose: MagicLinkPurpose;
    email: string;
    locale: Locale;
    inviteId?: string;
  }): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(magicLinks).values({
      tokenHash: hashToken(token),
      purpose: params.purpose,
      email: params.email.trim().toLowerCase(),
      locale: params.locale,
      inviteId: params.inviteId,
      expiresAt: new Date(Date.now() + this.ttlMinutes * 60_000),
    });
    return token;
  }

  /** Public URL embedded in the email (same-origin through Caddy/Vite proxy). */
  urlFor(token: string): string {
    return `${this.webAppUrl}/api/auth/magic-link/${token}`;
  }

  /**
   * Consume a token. Returns the user to sign in and whether the account was
   * just created. Any problem (unknown, used, expired, dead invite) throws
   * the same generic error — the email holder cannot probe state.
   */
  async consume(token: string): Promise<ConsumedMagicLink> {
    return this.db.transaction(async (tx) => {
      const [link] = await tx
        .select()
        .from(magicLinks)
        .where(eq(magicLinks.tokenHash, hashToken(token)))
        .for("update")
        .limit(1);
      if (link === undefined || link.usedAt !== null || link.expiresAt.getTime() < Date.now()) {
        throw new MagicLinkInvalidError();
      }

      let user: User;
      let isNewAccount = false;

      if (link.purpose === "create_account") {
        if (link.inviteId === null) throw new MagicLinkInvalidError();
        // The invite must still be unredeemed and unexpired — lock it so two
        // concurrent consumptions cannot both redeem it.
        const [invite] = await tx
          .select()
          .from(invites)
          .where(eq(invites.id, link.inviteId))
          .for("update")
          .limit(1);
        if (
          invite === undefined ||
          invite.redeemedAt !== null ||
          invite.expiresAt.getTime() < Date.now()
        ) {
          throw new MagicLinkInvalidError();
        }

        const [existing] = await tx
          .select()
          .from(users)
          .where(and(eq(users.email, link.email), isNull(users.deletedAt)))
          .limit(1);
        if (existing !== undefined) {
          // The magic link proves mailbox ownership — sign the existing
          // member in rather than leaking that the address is taken.
          user = existing;
        } else {
          const [created] = await tx
            .insert(users)
            .values({ email: link.email, locale: link.locale })
            .returning();
          if (created === undefined) throw new MagicLinkInvalidError();
          user = created;
          isNewAccount = true;
        }

        // Vouching record (spec §3.1): redeemed-by binds invite ↔ member,
        // for trust & safety only — never displayed publicly.
        await tx
          .update(invites)
          .set({ redeemedAt: new Date(), redeemedById: user.id })
          .where(eq(invites.id, invite.id));
      } else {
        const [existing] = await tx
          .select()
          .from(users)
          .where(and(eq(users.email, link.email), isNull(users.deletedAt)))
          .limit(1);
        if (existing === undefined) throw new MagicLinkInvalidError();
        user = existing;
      }

      await tx.update(magicLinks).set({ usedAt: new Date() }).where(eq(magicLinks.id, link.id));
      return { user, isNewAccount, locale: user.locale as Locale };
    });
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
