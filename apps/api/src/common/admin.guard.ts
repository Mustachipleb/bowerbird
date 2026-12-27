import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext as NestExecutionContext,
} from "@nestjs/common";
import { ErrorCodes } from "@bowerbird/contracts";
import { parseCookie } from "cookie";

import { SessionsService } from "../auth/sessions.service.js";
import { SESSION_COOKIE, type AuthenticatedRequest } from "./session.guard.js";

/**
 * Session + role guard for the admin surface (M5): the session must
 * resolve to an active user with `role = "admin"`.
 *
 * The failure envelopes are deliberately different: no/invalid session is
 * 401 (nothing to authorize), a signed-in member on an admin route is
 * 403 (authenticated, not permitted). Neither reveals anything beyond
 * the caller's own state.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly sessions: SessionsService) {}

  async canActivate(context: NestExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.cookie;
    const token = header === undefined ? undefined : parseCookie(header)[SESSION_COOKIE];
    const user = token === undefined ? null : await this.sessions.validateToken(token);
    if (user === null) {
      throw new UnauthorizedException({
        code: ErrorCodes.UNAUTHORIZED,
        message: "Authentication required",
      });
    }
    if (user.role !== "admin") {
      throw new ForbiddenException({
        code: ErrorCodes.FORBIDDEN,
        message: "This action requires an administrator",
      });
    }
    req.user = user;
    return true;
  }
}
