import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

import { hashToken } from "../auth/sessions.service.js";

/**
 * Session-aware throttler tracker.
 *
 * The default throttler tracks by IP — which lets one NAT'd household
 * exhaust another member's budget, and (worse for the safety tools) lets
 * a shared egress IP block unrelated members from filing reports. When a
 * session cookie is present we track the HASHED session (never the raw
 * token — the hash is what the sessions table stores), falling back to
 * the IP for anonymous traffic. Per-member limits then mean what they say
 * ("5 reports per member per hour", contracts trust.ts).
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const headers = req.headers as { cookie?: string } | undefined;
    const cookie = headers?.cookie ?? "";
    const match = /(?:^|;\s*)bb_session=([^;]+)/.exec(cookie);
    if (match !== null && match[1] !== undefined) {
      return Promise.resolve(`session:${hashToken(match[1])}`);
    }
    return Promise.resolve((req.ip as string | undefined) ?? "unknown");
  }
}
