import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { PgBossService } from "../jobs/pg-boss.service.js";

import {
  NOTIFICATION_DELIVER_JOB,
  type DeferredNotification,
} from "./notification-queue.js";
import { ConversationsService } from "./conversations.service.js";

/**
 * The retention queues (pg-boss job names). pg-boss 12 validates queue
 * names against `/^[\w.\-/]+$/` — colons are rejected, hence the dots.
 */
export const CONVERSATION_ARCHIVE_JOB = "conversations.archive";
export const CONVERSATION_PURGE_JOB = "conversations.purge";

/**
 * Daily at 04:30 Europe/Brussels (after the 04:00 matching job) and 05:00 —
 * quiet hours, before members wake up. The zone is pinned via the
 * schedule's `tz` option (the same decision as the matching schedule:
 * Europe/Brussels, product decision 2026-12-26).
 */
const ARCHIVE_CRON = "30 4 * * *";
const PURGE_CRON = "0 5 * * *";

/**
 * Conversation retention jobs (M4, spec §4.5):
 * - `conversations.archive` — archive conversations dormant for 30 days
 *   (cleanup, not punishment; no notification nag). Idempotent: only
 *   `active` rows are touched, so a re-run is a no-op.
 * - `conversations.purge` — delete archived conversations past the 180-day
 *   retention window (messages cascade). The mechanism exists now; M5
 *   publishes the retention-schedule page and reviews the window.
 *
 * Both are safe to re-run and safe to run alongside each other (the purge
 * only touches `archived` rows the archive job itself created).
 */
@Injectable()
export class ConversationJobsService implements OnModuleInit {
  private readonly logger = new Logger(ConversationJobsService.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly conversations: ConversationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const boss = await this.pgBoss.ready();
    if (boss === null) return; // JOBS_ENABLED=false — tests drive retention directly.

    // Same pg-boss 12 lifecycle as the matching jobs (pinned by
    // matching-jobs.service.spec.ts): createQueue() (idempotent) before
    // work()/schedule(); queue names reject colons.
    await boss.createQueue(CONVERSATION_ARCHIVE_JOB);
    await boss.work(CONVERSATION_ARCHIVE_JOB, async () => {
      try {
        await this.conversations.archiveInactive();
      } catch (err) {
        // Log and continue: a retry re-runs the (idempotent) pass safely.
        this.logger.error(
          `conversation archive pass failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
    await boss.schedule(CONVERSATION_ARCHIVE_JOB, ARCHIVE_CRON, {}, { tz: "Europe/Brussels" });
    this.logger.log(`scheduled ${CONVERSATION_ARCHIVE_JOB} (${ARCHIVE_CRON} Europe/Brussels)`);

    await boss.createQueue(CONVERSATION_PURGE_JOB);
    await boss.work(CONVERSATION_PURGE_JOB, async () => {
      try {
        await this.conversations.purgeArchived();
      } catch (err) {
        this.logger.error(
          `conversation purge pass failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
    await boss.schedule(CONVERSATION_PURGE_JOB, PURGE_CRON, {}, { tz: "Europe/Brussels" });
    this.logger.log(`scheduled ${CONVERSATION_PURGE_JOB} (${PURGE_CRON} Europe/Brussels)`);

    // Deferred courtesy notifications (character pass P6-8, TODO P6-8):
    // quiet hours hold the two opt-in events for the window's end. Only
    // these two event types can ever land here — auth/security mail is
    // never queued (see notification-queue.ts).
    await boss.createQueue(NOTIFICATION_DELIVER_JOB);
    await boss.work(NOTIFICATION_DELIVER_JOB, async (jobs) => {
      for (const job of jobs) {
        try {
          await this.conversations.deliverDeferred(job.data as DeferredNotification);
        } catch (err) {
          // Log and continue: deliverDeferred swallows per-item failures,
          // so a retry can only re-run safely.
          this.logger.error(
            `deferred notification failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    });
    this.logger.log(`registered ${NOTIFICATION_DELIVER_JOB} (quiet-hours delivery)`);
  }
}
