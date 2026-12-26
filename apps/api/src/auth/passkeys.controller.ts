import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import {
  passkeyListSchema,
  sessionResponseSchema,
  type PasskeyList,
  type SessionResponse,
} from "@bowerbird/contracts";
import type { Response } from "express";
import { z } from "zod";

import { CurrentUser, SESSION_COOKIE, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";
import { PasskeysService, PasskeyError } from "./passkeys.service.js";
import { SessionsService } from "./sessions.service.js";

/**
 * WebAuthn passkeys — an optional add-on (magic link stays primary).
 *
 * Browser payloads (navigator.credentials.create/get JSON) are verified
 * deeply by SimpleWebAuthn itself, so the wire schemas here stay permissive;
 * the Zod pipe only enforces the envelope (challenge id + response object).
 */

/** The browser credential JSON — verified by SimpleWebAuthn, not by us. */
const credentialResponseSchema = z.object({
  id: z.string().min(1),
  rawId: z.unknown().optional(),
  response: z.unknown().optional(),
  type: z.string().optional(),
});

const verifyRegistrationBodySchema = z.object({
  challengeId: z.string().min(1),
  credential: credentialResponseSchema,
});

const loginOptionsBodySchema = z.object({
  email: z.email(),
});

const verifyLoginBodySchema = z.object({
  email: z.email(),
  challengeId: z.string().min(1),
  credential: credentialResponseSchema,
});

@Controller("auth/passkeys")
export class PasskeysController {
  constructor(
    private readonly passkeys: PasskeysService,
    private readonly sessions: SessionsService,
  ) {}

  /** Step 1 of adding a passkey (authenticated). */
  @Post("register/options")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async registrationOptions(@CurrentUser() user: User): Promise<unknown> {
    return this.passkeys.createRegistrationChallenge(user.id);
  }

  /** Step 2: verify the authenticator response and store the credential. */
  @Post("register/verify")
  @UseGuards(SessionGuard)
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @HttpCode(204)
  async verifyRegistration(
    @CurrentUser() user: User,
    @Body(new ZodPipe(verifyRegistrationBodySchema))
    body: z.infer<typeof verifyRegistrationBodySchema>,
  ): Promise<void> {
    await this.guarded(() =>
      this.passkeys.completeRegistration(
        user.id,
        body.challengeId,
        body.credential as unknown as RegistrationResponseJSON,
      ),
    );
  }

  /** Passkey login, step 1: options for the given email (no enumeration). */
  @Post("login/options")
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @HttpCode(200)
  async loginOptions(
    @Body(new ZodPipe(loginOptionsBodySchema)) body: z.infer<typeof loginOptionsBodySchema>,
  ): Promise<unknown> {
    return this.passkeys.createAuthenticationChallenge(body.email);
  }

  /** Passkey login, step 2: verify → session cookie → the session user. */
  @Post("login/verify")
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @HttpCode(200)
  async verifyLogin(
    @Body(new ZodPipe(verifyLoginBodySchema))
    body: z.infer<typeof verifyLoginBodySchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionResponse> {
    const user = await this.guarded(() =>
      this.passkeys.completeAuthentication(
        body.email,
        body.challengeId,
        body.credential as unknown as AuthenticationResponseJSON,
      ),
    );
    const { token } = await this.sessions.create(user.id);
    res.cookie(SESSION_COOKIE, token, this.sessions.cookieOptions());
    const passkeyCount = await this.sessions.countPasskeys(user.id);
    return sessionResponseSchema.parse({
      id: user.id,
      email: user.email,
      locale: user.locale,
      role: user.role,
      passkeyCount,
    });
  }

  /** The signed-in user's passkeys (id + timestamps only — no metrics). */
  @Get()
  @UseGuards(SessionGuard)
  async list(@CurrentUser() user: User): Promise<PasskeyList> {
    const passkeys = await this.passkeys.listForUser(user.id);
    return passkeyListSchema.parse({
      passkeys: passkeys.map((p) => ({
        id: p.id,
        createdAt: p.createdAt.toISOString(),
        lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
      })),
    });
  }

  /** Remove one of the signed-in user's own passkeys. */
  @Delete(":id")
  @UseGuards(SessionGuard)
  @HttpCode(204)
  async deletePasskey(@CurrentUser() user: User, @Param("id") id: string): Promise<void> {
    const deleted = await this.passkeys.deleteCredential(user.id, id);
    if (!deleted) {
      // One honest 404 for "not yours" and "doesn't exist" — same shape.
      throw new NotFoundException({
        code: "passkey_not_found",
        message: "No such passkey",
      });
    }
  }

  /** Map passkey failures onto honest, non-probing HTTP errors. */
  private async guarded<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof PasskeyError) {
        // Unknown/expired challenge or bad assertion: same generic 401 —
        // nothing here may reveal account state.
        throw new UnauthorizedException({
          code: "passkey_verification_failed",
          message: "Passkey verification failed",
        });
      }
      throw err;
    }
  }
}
