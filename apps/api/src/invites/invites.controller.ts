import { Body, Controller, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  acceptedResponseSchema,
  inviteBalanceSchema,
  inviteCreateResponseSchema,
  inviteRedeemRequestSchema,
  type AcceptedResponse,
  type InviteBalance,
  type InviteCreateResponse,
  type InviteRedeemRequest,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";
import { InvitesService } from "./invites.service.js";

/**
 * Invite endpoints (spec §3.1). Redemption is public (it is the front door
 * of the invite-only beta) but rate-limited; budget management requires a
 * session. Nothing here exposes codes publicly or counts them for anyone
 * but their owner.
 */
@Controller("invites")
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  /** Redeem step 1: validate the code, send the account-creation magic link. */
  @Post("redeem")
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @HttpCode(202)
  async redeem(
    @Body(new ZodPipe(inviteRedeemRequestSchema)) body: InviteRedeemRequest,
  ): Promise<AcceptedResponse> {
    await this.invites.redeem(body);
    return acceptedResponseSchema.parse({ accepted: true });
  }

  /** Create one invite from the member's banked budget. */
  @Post()
  @UseGuards(SessionGuard)
  @HttpCode(201)
  async create(@CurrentUser() user: User): Promise<InviteCreateResponse> {
    const invite = await this.invites.createForUser(user);
    return inviteCreateResponseSchema.parse(invite);
  }

  /** The member's own invite budget (theirs only — never public). */
  @Get("balance")
  @UseGuards(SessionGuard)
  async balance(@CurrentUser() user: User): Promise<InviteBalance> {
    return inviteBalanceSchema.parse(await this.invites.getBalance(user));
  }
}
