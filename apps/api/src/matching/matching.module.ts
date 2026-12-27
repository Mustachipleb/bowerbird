import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { JobsModule } from "../jobs/jobs.module.js";
import { MembersModule } from "../members/members.module.js";

import { DailySetsService } from "./daily-sets.service.js";
import { InterestsService } from "./interests.service.js";
import { MatchingController } from "./matching.controller.js";
import { MatchingJobsService } from "./matching-jobs.service.js";

/**
 * Matching (M3, spec §4.2/§4.3): daily introduction sets, interest rounds
 * and matches. AuthModule brings SessionsService (the SessionGuard every
 * matching endpoint runs behind) and MailService; MembersModule the shared
 * member directory; ConversationsModule opens the conversation when a match
 * forms (M4); JobsModule brings the pg-boss lifecycle.
 */
@Module({
  imports: [AuthModule, MembersModule, ConversationsModule, JobsModule],
  controllers: [MatchingController],
  providers: [DailySetsService, InterestsService, MatchingJobsService],
})
export class MatchingModule {}
