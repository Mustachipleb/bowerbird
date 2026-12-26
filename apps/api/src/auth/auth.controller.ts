import { Body, Controller, Get, HttpCode, Post, Res, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";
import {
  acceptedResponseSchema,
  magicLinkRequestSchema,
  sessionResponseSchema,
  type AcceptedResponse,
  type Locale,
  type MagicLinkRequest,
  type SessionResponse,
} from "@bowerbird/contracts";
import type { Request, Response } from "express";

import type { Env } from "../config/env.js";
import { DEFAULT_LOCALE } from "../config/locales.js";
import {
  CurrentUser,
  SESSION_COOKIE,
  SessionGuard,
  parseCookies,
} from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";
import { UsersService } from "../users/users.service.js";
import { MagicLinkInvalidError, MagicLinksService } from "./magic-links.service.js";
import { MailService } from "./mail.service.js";
import { SessionsService } from "./sessions.service.js";

/**
 * Magic-link auth (architecture §4): session cookies, no passwords.
 *
 * - `POST /auth/magic-link` asks for a login link. The response is identical
 *   whether or not the address has an account (no enumeration).
 * - `GET /auth/magic-link/:token` is the emailed URL: consume → session
 *   cookie → redirect into the app. Failures redirect to one quiet error
 *   page — every failure mode looks the same to the caller.
 * - Account *creation* never happens here: it happens through invite
 *   redemption (spec §3.1), which issues a "create_account" link.
 */
@Controller("auth")
export class AuthController {
  constructor(
    private readonly magicLinks: MagicLinksService,
    private readonly mail: MailService,
    private readonly sessions: SessionsService,
    private readonly users: UsersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post("magic-link")
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @HttpCode(202)
  async requestMagicLink(
    @Body(new ZodPipe(magicLinkRequestSchema)) body: MagicLinkRequest,
  ): Promise<AcceptedResponse> {
    const email = body.email.trim().toLowerCase();
    const locale: Locale = body.locale ?? DEFAULT_LOCALE;
    const user = await this.users.findActiveByEmail(email);
    if (user !== null) {
      const token = await this.magicLinks.issue({ purpose: "login", email, locale });
      await this.mail.sendMagicLink({
        to: email,
        locale,
        url: this.magicLinks.urlFor(token),
        kind: "login",
      });
    }
    // Same 202 + same body either way: the caller learns nothing.
    return acceptedResponseSchema.parse({ accepted: true });
  }

  @Get("magic-link/:token")
  async consumeMagicLink(@Res() res: Response): Promise<void> {
    const webAppUrl = this.config.get("WEB_APP_URL", { infer: true });
    const token = (res.req.params as { token?: string }).token ?? "";
    try {
      const consumed = await this.magicLinks.consume(token);
      const { token: sessionToken } = await this.sessions.create(consumed.user.id);
      res.cookie(SESSION_COOKIE, sessionToken, this.sessions.cookieOptions());
      res.redirect(`${webAppUrl}/${consumed.locale}`);
    } catch (err) {
      if (!(err instanceof MagicLinkInvalidError)) throw err;
      // One generic destination for every failure mode — no state probing.
      res.redirect(`${webAppUrl}/${DEFAULT_LOCALE}/magic-link-error`);
    }
  }

  @Get("session")
  @UseGuards(SessionGuard)
  async getSession(@CurrentUser() user: User): Promise<SessionResponse> {
    const passkeyCount = await this.sessions.countPasskeys(user.id);
    return sessionResponseSchema.parse({
      id: user.id,
      email: user.email,
      locale: user.locale,
      role: user.role,
      passkeyCount,
    });
  }

  @Post("logout")
  @UseGuards(SessionGuard)
  @HttpCode(204)
  async logout(@Res({ passthrough: true }) res: Response): Promise<void> {
    const token = parseCookies((res.req as Request).headers.cookie)[SESSION_COOKIE];
    if (token !== undefined) await this.sessions.destroy(token);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }
}
