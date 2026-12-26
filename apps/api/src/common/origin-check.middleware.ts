import { ForbiddenException, Injectable, type NestMiddleware } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { NextFunction, Request, Response } from "express";

import type { Env } from "../config/env.js";
import { ErrorCodes } from "@bowerbird/contracts";

/**
 * Defense-in-depth CSRF protection for the cookie-authenticated API.
 *
 * The session cookie is `SameSite=Lax`, which already stops cross-site form
 * POSTs; this middleware adds an explicit Origin (or Referer) allow-list for
 * every state-changing request that carries one. Browsers always send Origin
 * on cross-origin *and* most same-origin fetch POSTs; non-browser clients
 * (CLI, tests, email link prefetchers) send neither and pass through — they
 * cannot carry a stolen cookie either.
 *
 * Allowed origins: the configured public app origin (WEB_APP_URL — same
 * origin through Caddy in production, the Vite dev server in dev).
 */
@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  constructor(private readonly config: ConfigService<Env, true>) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      next();
      return;
    }

    const origin = this.requestOrigin(req);
    if (origin === null) {
      // No Origin/Referer at all: non-browser client, nothing to check.
      next();
      return;
    }

    const allowed = this.config.get("WEB_APP_URL", { infer: true });
    if (origin !== allowed) {
      throw new ForbiddenException({
        code: ErrorCodes.ORIGIN_REJECTED,
        message: "Origin not allowed",
      });
    }
    next();
  }

  /** Normalized origin from the Origin header, else the Referer's origin. */
  private requestOrigin(req: Request): string | null {
    const header = req.headers.origin ?? req.headers.referer;
    if (header === undefined) return null;
    try {
      return new URL(header).origin;
    } catch {
      // Unparseable Origin/Referer on a state-changing request: reject.
      return "invalid";
    }
  }
}
