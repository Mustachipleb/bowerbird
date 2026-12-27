import { type MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";

import { AuthModule } from "./auth/auth.module.js";
import { AppConfigModule } from "./config/config.module.js";
import type { Env } from "./config/env.js";
import { OriginCheckMiddleware } from "./common/origin-check.middleware.js";
import { UserThrottlerGuard } from "./common/user-throttler.guard.js";
import { ConversationsModule } from "./conversations/conversations.module.js";
import { DbModule } from "./db/db.module.js";
import { ExportModule } from "./export/export.module.js";
import { HealthModule } from "./health/health.module.js";
import { HousekeepingModule } from "./housekeeping/housekeeping.module.js";
import { IntakeModule } from "./intake/intake.module.js";
import { InvitesModule } from "./invites/invites.module.js";
import { MatchingModule } from "./matching/matching.module.js";
import { MembersModule } from "./members/members.module.js";
import { PhotosModule } from "./photos/photos.module.js";
import { ProfilesModule } from "./profiles/profiles.module.js";
import { PushModule } from "./push/push.module.js";
import { TrustModule } from "./trust/trust.module.js";
import { UsersModule } from "./users/users.module.js";

/**
 * M1 wiring: identity (magic link + passkey sessions), invites, curated
 * intake, housekeeping. M2 adds the bower (profiles + photos). M3 adds
 * matching (daily introduction sets + interest rounds, with the pg-boss
 * job runner). M4 adds conversations (per-match threads, graceful close,
 * dormancy archiving, opt-in notifications). M5 adds trust (blocks wired
 * into eligibility/interests/messaging; the report/moderation machinery
 * lands with the admin surface). M5 also adds data rights (GDPR export
 * + account erasure, TODO P3-4). M6 adds the installable PWA and opt-in
 * web push (PushModule — neutral payloads, VAPID fail-safe). Global
 * defenses: throttling
 * (in-memory; fine for the single-instance beta) and the Origin
 * allow-list for cookie-authenticated state changes (CSRF defense-in-depth
 * on top of SameSite=Lax).
 *
 * Logging (audit F8): pino via nestjs-pino — structured JSON with request
 * ids, cookie/authorization headers redacted, level per NODE_ENV (or the
 * LOG_LEVEL override; the test suites force "silent"). Services keep the
 * Nest Logger API; free-text redaction lives in common/redact.ts.
 */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const nodeEnv = config.get("NODE_ENV", { infer: true });
        return {
          pinoHttp: {
            level:
              config.get("LOG_LEVEL", { infer: true }) ??
              (nodeEnv === "test" ? "silent" : nodeEnv === "production" ? "info" : "debug"),
            redact: {
              paths: [
                "req.headers.cookie",
                "req.headers.authorization",
                "res.headers['set-cookie']",
              ],
              censor: "[redacted]",
            },
          },
        };
      },
    }),
    DbModule,
    HealthModule,
    UsersModule,
    AuthModule,
    InvitesModule,
    IntakeModule,
    ProfilesModule,
    PhotosModule,
    MembersModule,
    ConversationsModule,
    MatchingModule,
    TrustModule,
    PushModule,
    ExportModule,
    HousekeepingModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),
  ],
  providers: [{ provide: APP_GUARD, useClass: UserThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginCheckMiddleware).forRoutes("*");
  }
}
