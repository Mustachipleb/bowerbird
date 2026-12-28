import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { JobsModule } from "../jobs/jobs.module.js";
import { MembersModule } from "../members/members.module.js";
import { TrustModule } from "../trust/trust.module.js";

import { DailySetsService } from "./daily-sets.service.js";
import { InterestsService } from "./interests.service.js";
import { MatchingController } from "./matching.controller.js";
import { MatchingJobsService } from "./matching-jobs.service.js";
import { RestingService } from "./resting.service.js";

/**
 * Matching (M3, spec §4.2/§4.3): daily introduction sets, interest rounds
 * and matches. AuthModule brings SessionsService (the SessionGuard every
 * matching endpoint runs behind) and MailService; MembersModule the shared
 * member directory; ConversationsModule opens the conversation when a match
 * forms (M4); TrustModule the block gates (M5 — blocked pairs are never
 * introduced and never say yes); JobsModule brings the pg-boss lifecycle.
 */
@Module({
  imports: [AuthModule, MembersModule, ConversationsModule, TrustModule, JobsModule],
  controllers: [MatchingController],
  providers: [DailySetsService, InterestsService, MatchingJobsService, RestingService],
})
export class MatchingModule {}
