import { type MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

import { AuthModule } from "./auth/auth.module.js";
import { AppConfigModule } from "./config/config.module.js";
import { OriginCheckMiddleware } from "./common/origin-check.middleware.js";
import { DbModule } from "./db/db.module.js";
import { HealthModule } from "./health/health.module.js";
import { HousekeepingModule } from "./housekeeping/housekeeping.module.js";
import { IntakeModule } from "./intake/intake.module.js";
import { InvitesModule } from "./invites/invites.module.js";
import { PhotosModule } from "./photos/photos.module.js";
import { ProfilesModule } from "./profiles/profiles.module.js";
import { UsersModule } from "./users/users.module.js";

/**
 * M1 wiring: identity (magic link + passkey sessions), invites, curated
 * intake, housekeeping. M2 adds the bower (profiles + photos). Global
 * defenses: throttling (in-memory; fine for the single-instance beta) and
 * the Origin allow-list for cookie-authenticated state changes (CSRF
 * defense-in-depth on top of SameSite=Lax).
 *
 * Structured logging (pino via nestjs-pino, with redaction and request ids)
 * is still pending — tracked as audit F8 (TODO.md P0-7); Nest's Logger is
 * used meanwhile and carries no PII.
 */
@Module({
  imports: [
    AppConfigModule,
    DbModule,
    HealthModule,
    UsersModule,
    AuthModule,
    InvitesModule,
    IntakeModule,
    ProfilesModule,
    PhotosModule,
    HousekeepingModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginCheckMiddleware).forRoutes("*");
  }
}
