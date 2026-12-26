import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { eq } from "drizzle-orm";

import {
  ErrorCodes,
  type InviteBalance,
  type InviteCreateResponse,
  type InviteRedeemRequest,
} from "@bowerbird/contracts";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { invites, users, type User } from "../db/schema.js";
import { MagicLinksService } from "../auth/magic-links.service.js";
import { MailService } from "../auth/mail.service.js";
import { availableInvites } from "./balance.js";
import { generateInviteCode } from "./code.js";

/** Transaction handle type (drizzle's NodePg transaction callback arg). */
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Invite flow (spec §3.1):
 * - members create invites from their banked budget (2/month, cap 5),
 * - anyone redeems a code → magic link → account created at link consumption
 *   (see MagicLinksService), the invite bound to its inviter for vouching.
 *
 * Codes are single-use with a 30-day validity, never purchasable, never
 * counted publicly. No waitlist positions exist anywhere (the intake form is
 * the only path without an invite, and it returns nothing but "accepted").
 */

/** Unique-code insert retries before giving up (16 chars from 32-symbol
 *  alphabet — collisions are astronomically unlikely, this is belt & braces). */
const CODE_INSERT_ATTEMPTS = 5;

@Injectable()
export class InvitesService {
  private readonly ttlDays: number;
  private readonly perMonth: number;
  private readonly cap: number;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    private readonly magicLinks: MagicLinksService,
    private readonly mail: MailService,
  ) {
    this.ttlDays = config.get("INVITE_TTL_DAYS", { infer: true });
    this.perMonth = config.get("INVITES_PER_MONTH", { infer: true });
    this.cap = config.get("INVITE_CAP", { infer: true });
  }

  /** The member's own budget — shown to them only, never public (spec §2.2). */
  async getBalance(user: User): Promise<InviteBalance> {
    const issuances = await this.issuedAts(user.id);
    return {
      available: availableInvites({
        createdAt: user.createdAt,
        issuances,
        paused: user.invitePaused,
        perMonth: this.perMonth,
        cap: this.cap,
      }),
      cap: this.cap,
      perMonth: this.perMonth,
      issued: issuances.length,
      paused: user.invitePaused,
    };
  }

  /** Create one invite from the member's budget (transactional, race-safe). */
  async createForUser(user: User): Promise<InviteCreateResponse> {
    return this.db.transaction(async (tx) => {
      // Lock the member row so two concurrent creates cannot both pass the
      // budget check.
      const [locked] = await tx
        .select()
        .from(users)
        .where(eq(users.id, user.id))
        .for("update")
        .limit(1);
      if (locked === undefined || locked.deletedAt !== null) {
        throw new NotFoundException({ code: ErrorCodes.NOT_FOUND, message: "User not found" });
      }

      const issuances = await this.issuedAtsIn(tx, user.id);
      const available = availableInvites({
        createdAt: locked.createdAt,
        issuances,
        paused: locked.invitePaused,
        perMonth: this.perMonth,
        cap: this.cap,
      });
      if (available < 1) {
        throw new ConflictException({
          code: "invite_budget_empty",
          message: "No invites available right now",
        });
      }

      const expiresAt = new Date(Date.now() + this.ttlDays * 86_400_000);
      for (let attempt = 0; attempt < CODE_INSERT_ATTEMPTS; attempt += 1) {
        const code = generateInviteCode();
        try {
          const [row] = await tx
            .insert(invites)
            .values({ code, createdById: user.id, expiresAt })
            .returning();
          if (row !== undefined) {
            return { code, expiresAt: expiresAt.toISOString() };
          }
        } catch (err) {
          // Retry only on unique-code collision (Postgres 23505); anything
          // else must surface, not be masked as "exhausted".
          if ((err as { code?: string }).code !== "23505") throw err;
        }
      }
      // Unreachable in practice: 32^16 code space.
      throw new ConflictException({
        code: "invite_code_exhausted",
        message: "Could not allocate an invite code",
      });
    });
  }

  /**
   * Redeem step 1 (public): validate the code and send the account-creation
   * magic link. The code itself is only consumed when that link is used —
   * atomically with account creation (spec §3.1).
   */
  async redeem(body: InviteRedeemRequest): Promise<void> {
    const [invite] = await this.db
      .select()
      .from(invites)
      .where(eq(invites.code, body.code))
      .limit(1);
    if (
      invite === undefined ||
      invite.redeemedAt !== null ||
      invite.expiresAt.getTime() < Date.now()
    ) {
      // One generic answer for unknown/used/expired: codes are secrets, but
      // there is still no reason to explain which failure happened.
      throw new NotFoundException({
        code: "invite_invalid",
        message: "This invite code is not valid (any longer)",
      });
    }

    const token = await this.magicLinks.issue({
      purpose: "create_account",
      email: body.email,
      locale: body.locale,
      inviteId: invite.id,
    });
    await this.mail.sendMagicLink({
      to: body.email,
      locale: body.locale,
      url: this.magicLinks.urlFor(token),
      kind: "signup",
    });
  }

  /** Creation timestamps of invites drawn from this member's budget (all time). */
  private async issuedAts(userId: string): Promise<Date[]> {
    const rows = await this.db
      .select({ createdAt: invites.createdAt })
      .from(invites)
      .where(eq(invites.createdById, userId));
    return rows.map((row) => row.createdAt);
  }

  private async issuedAtsIn(tx: Tx, userId: string): Promise<Date[]> {
    const rows = await tx
      .select({ createdAt: invites.createdAt })
      .from(invites)
      .where(eq(invites.createdById, userId));
    return rows.map((row) => row.createdAt);
  }
}
