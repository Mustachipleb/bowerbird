import { Module } from "@nestjs/common";

import { PgBossService } from "./pg-boss.service.js";

/**
 * Durable job infrastructure (product decision 2026-12-26: pg-boss on
 * Postgres). Domain modules import this and register their own schedules
 * and work handlers; M4's conversation archive job will do the same.
 */
@Module({
  providers: [PgBossService],
  exports: [PgBossService],
})
export class JobsModule {}
