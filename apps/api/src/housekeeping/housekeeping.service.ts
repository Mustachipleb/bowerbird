import { Injectable, Logger } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { lt } from "drizzle-orm";

import { DB, type Database } from "../db/db.module.js";
import { intakeRequests, magicLinks, sessions } from "../db/schema.js";

/**
 * Intake submissions carry email + city + declared gender (special category)
 * and outlive their purpose the moment a decision is communicated: 12 months
 * after submission they are purged regardless of status (the retention
 * schedule — docs/retention.md, TODO P3-4).
 */
export const INTAKE_RETENTION_DAYS = 365;

/**
 * Housekeeping (architecture §4: @nestjs/schedule for retention-ish cleanup).
 *
 * Privacy by expiry: session rows and magic-link hashes (both secret material)
 * are purged shortly after they stop being usable, and intake submissions
 * expire at {@link INTAKE_RETENTION_DAYS}. Invite rows are *records*
 * (vouching history) and stay — the codes carry no identity once the
 * erasure flow nulls their references. Conversation retention (archive after
 * 30 dormant days, purge 180 after archive) runs through pg-boss
 * (conversation-jobs.service.ts), and account erasure through the
 * data-rights module (export/export.service.ts) — see docs/retention.md.
 */
@Injectable()
export class HousekeepingService {
  private readonly logger = new Logger(HousekeepingService.name);

  constructor(@Inject(DB) private readonly db: Database) {}

  /** Nightly at 03:00 UTC. */
  @Cron("0 3 * * *", { name: "purge-expired-auth-material" })
  async purgeExpiredAuthMaterial(): Promise<void> {
    const now = new Date();
    const purgedSessions = await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, now))
      .returning({ id: sessions.id });
    // Magic links: keep used/unused ones for at most 24h past expiry (debug
    // window), then purge the hashes.
    const cutoff = new Date(now.getTime() - 86_400_000);
    const purgedLinks = await this.db
      .delete(magicLinks)
      .where(lt(magicLinks.expiresAt, cutoff))
      .returning({ id: magicLinks.id });
    this.logger.log(
      `housekeeping: purged ${purgedSessions.length} expired sessions, ${purgedLinks.length} stale magic links`,
    );
  }

  /** Nightly at 03:30 UTC — the intake retention ceiling (docs/retention.md). */
  @Cron("30 3 * * *", { name: "purge-stale-intake" })
  async purgeStaleIntake(): Promise<void> {
    const cutoff = new Date(Date.now() - INTAKE_RETENTION_DAYS * 86_400_000);
    const purged = await this.db
      .delete(intakeRequests)
      .where(lt(intakeRequests.createdAt, cutoff))
      .returning({ id: intakeRequests.id });
    this.logger.log(
      `housekeeping: purged ${purged.length} intake submissions older than ${INTAKE_RETENTION_DAYS} days`,
    );
  }
}
