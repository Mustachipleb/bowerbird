import { Body, Controller, Delete, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import {
  pushSubscriptionListSchema,
  pushSubscriptionRequestSchema,
  pushUnsubscribeRequestSchema,
  vapidPublicKeySchema,
  type PushSubscriptionList,
  type PushSubscriptionRequest,
  type PushUnsubscribeRequest,
  type VapidPublicKey,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { PushService } from "./push.service.js";

/**
 * Web push endpoints (M6, TODO P4-2).
 *
 * Session-guarded and self-scoped: a member stores, lists and drops their
 * OWN browser subscriptions only. The list view is endpoint + createdAt —
 * the subscription keys (including the `auth` secret) never come back.
 * There is no endpoint that sends a push: delivery happens server-side
 * from the conversation events, gated by the member's own opt-in
 * preferences (default off).
 */
@Controller("me/push-subscriptions")
@UseGuards(SessionGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  /**
   * Store a browser subscription (opt-in happens client-side: permission +
   * an explicit toggle; the server only records what the member turned
   * on). Identical envelope whether the endpoint is new or refreshed.
   */
  @Post()
  @HttpCode(201)
  async subscribe(
    @CurrentUser() user: User,
    @Body(new ZodPipe(pushSubscriptionRequestSchema)) body: PushSubscriptionRequest,
  ): Promise<{ accepted: true }> {
    await this.push.subscribe(user.id, body);
    return { accepted: true as const };
  }

  /** The member's own subscriptions — keys never leave the server. */
  @Get()
  async list(@CurrentUser() user: User): Promise<PushSubscriptionList> {
    return pushSubscriptionListSchema.parse(await this.push.listSubscriptions(user.id));
  }

  /** Drop one subscription (idempotent — dropping an unknown endpoint is fine). */
  @Delete()
  @HttpCode(204)
  async unsubscribe(
    @CurrentUser() user: User,
    @Body(new ZodPipe(pushUnsubscribeRequestSchema)) body: PushUnsubscribeRequest,
  ): Promise<void> {
    await this.push.unsubscribe(user.id, body.endpoint);
  }
}

/**
 * The VAPID public key (public information by design — the browser sends
 * it to push services when subscribing). `publicKey: null` means the
 * operator has not configured VAPID: the client then offers no push
 * toggle at all (fail-safe, no external service). No session — the key is
 * not sensitive.
 */
@Controller("push")
export class PushPublicKeyController {
  constructor(private readonly push: PushService) {}

  @Get("public-key")
  async publicKey(): Promise<VapidPublicKey> {
    return vapidPublicKeySchema.parse({ publicKey: this.push.getPublicKey() });
  }
}
