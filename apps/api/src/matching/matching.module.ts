import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { JobsModule } from "../jobs/jobs.module.js";

import { DailySetsService } from "./daily-sets.service.js";
import { InterestsService } from "./interests.service.js";
import { MatchingController } from "./matching.controller.js";
import { MatchingJobsService } from "./matching-jobs.service.js";

/**
 * Matching (M3, spec §4.2/§4.3): daily introduction sets, interest rounds
 * and matches. AuthModule brings SessionsService (the SessionGuard every
 * matching endpoint runs behind); the DB layer is global (DbModule);
 * JobsModule brings the pg-boss lifecycle.
 */
@Module({
  imports: [AuthModule, JobsModule],
  controllers: [MatchingController],
  providers: [DailySetsService, InterestsService, MatchingJobsService],
})
export class MatchingModule {}
