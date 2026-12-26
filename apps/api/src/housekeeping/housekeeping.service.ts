import { Injectable, Logger } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { lt } from "drizzle-orm";

import { DB, type Database } from "../db/db.module.js";
import { magicLinks, sessions } from "../db/schema.js";

/**
 * Housekeeping (architecture §4: @nestjs/schedule for retention-ish cleanup).
 *
 * Privacy by expiry: session rows and magic-link hashes (both secret material)
 * are purged shortly after they stop being usable. Invite rows and intake
 * submissions are *records* (vouching, cohort review) and stay — their
 * retention schedule is a compliance decision (M5/M6).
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
}
