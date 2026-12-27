import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import type { Job } from "pg-boss";

import { PgBossService } from "../jobs/pg-boss.service.js";

import { brusselsDay } from "./brussels-day.js";
import { DailySetsService } from "./daily-sets.service.js";

/**
 * The daily-set generation queue (pg-boss job name). pg-boss 12 validates
 * queue names against `/^[\w.\-/]+$/` — colons are rejected, hence the dot.
 */
export const DAILY_SETS_JOB = "matching.daily-sets";

/**
 * Daily at 04:00 Europe/Brussels (TODO P1-3) — after the Brussels day has
 * rolled over, so the new day's sets are ready before members wake up. The
 * zone is pinned via the schedule's `tz` option (product decision
 * 2026-12-26: every M3 day is a Europe/Brussels calendar day).
 */
const DAILY_SETS_CRON = "0 4 * * *";

/** Scheduled payloads carry no day — the handler resolves it at run time. */
export interface DailySetsJobData {
  /** Optional override (operator backfill via send()); absent = today. */
  day?: string;
}

/**
 * Matching job registration (M3): the daily introduction-set schedule and
 * its work handler.
 *
 * The handler is idempotent by construction — {@link DailySetsService.generateForDay}
 * skips members that already have a set for the day and the unique
 * viewer+candidate+day index rejects duplicates — so pg-boss retries (and
 * an operator `send()` backfill) are always safe. A failing member never
 * blocks the others: one bad viewer is logged and the rest still generate.
 */
@Injectable()
export class MatchingJobsService implements OnModuleInit {
  private readonly logger = new Logger(MatchingJobsService.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly dailySets: DailySetsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const boss = await this.pgBoss.ready();
    if (boss === null) return; // JOBS_ENABLED=false — tests drive generation directly.

    // pg-boss 12 queue lifecycle (both constraints cost real debugging and
    // are pinned by matching-jobs.service.spec.ts — the test suites force
    // JOBS_ENABLED=false, so only the browser e2e stack exercises this):
    // 1. createQueue() is idempotent (INSERT … ON CONFLICT DO NOTHING) and
    //    must run before schedule(): the schedule table's name is a foreign
    //    key onto queue.name. work() does NOT create a queue.
    // 2. Queue names must match /^[\w.\-/]+$/ — colons are rejected.
    await boss.createQueue(DAILY_SETS_JOB);
    await boss.work<DailySetsJobData>(DAILY_SETS_JOB, async (jobs: Job<DailySetsJobData>[]) => {
      for (const job of jobs) {
        const day = job.data?.day ?? brusselsDay();
        try {
          await this.dailySets.generateForDay(day);
        } catch (err) {
          // Log and continue: one bad batch must not stall the queue, and a
          // retry re-runs the whole (idempotent) day safely.
          this.logger.error(
            `daily-set generation failed for ${day}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    });
    await boss.schedule(DAILY_SETS_JOB, DAILY_SETS_CRON, {}, { tz: "Europe/Brussels" });
    this.logger.log(`scheduled ${DAILY_SETS_JOB} (${DAILY_SETS_CRON} Europe/Brussels)`);
  }
}
