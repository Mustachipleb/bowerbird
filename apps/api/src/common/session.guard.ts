import {
  Injectable,
  UnauthorizedException,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext as NestExecutionContext,
} from "@nestjs/common";
import { ErrorCodes } from "@bowerbird/contracts";
import type { Request } from "express";
import { parseCookie } from "cookie";

import type { User } from "../db/schema.js";

import { SessionsService } from "../auth/sessions.service.js";

/** Session cookie name — httpOnly, SameSite=Lax, Secure in production. */
export const SESSION_COOKIE = "bb_session";

/** Parse a Cookie header into a map (never throws on garbage input). */
export function parseCookies(header: string | undefined): Record<string, string | undefined> {
  if (header === undefined) return {};
  try {
    return parseCookie(header);
  } catch {
    return {};
  }
}

export interface AuthenticatedRequest extends Request {
  user?: User;
}

/**
 * Resolves the session cookie to a user. Attach per-route with
 * `@UseGuards(SessionGuard)`; the user lands on `req.user`.
 *
 * No passwords exist in this system (magic link + passkeys only), so there
 * is no credential handling here — just an opaque, hashed-at-rest token.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionsService) {}

  async canActivate(context: NestExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const user = token === undefined ? null : await this.sessions.validateToken(token);
    if (user === null) {
      throw new UnauthorizedException({
        code: ErrorCodes.UNAUTHORIZED,
        message: "Authentication required",
      });
    }
    req.user = user;
    return true;
  }
}

/** `@CurrentUser() user: User` — requires {@link SessionGuard}. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: NestExecutionContext): User => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (req.user === undefined) {
      throw new UnauthorizedException({
        code: ErrorCodes.UNAUTHORIZED,
        message: "Authentication required",
      });
    }
    return req.user;
  },
);
