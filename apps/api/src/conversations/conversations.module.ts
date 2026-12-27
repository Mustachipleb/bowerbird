import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { JobsModule } from "../jobs/jobs.module.js";
import { MembersModule } from "../members/members.module.js";
import { PushModule } from "../push/push.module.js";

import { ConversationJobsService } from "./conversation-jobs.service.js";
import { ConversationsController } from "./conversations.controller.js";
import { ConversationsService } from "./conversations.service.js";

/**
 * Conversations (M4, spec §4.5): one per formed match, opened idempotently
 * by the interest round (MatchingModule injects this service), with a
 * one-tap graceful close, gentle dormancy archiving and opt-in
 * notifications (default off). AuthModule brings SessionsService (the
 * SessionGuard) and MailService; MembersModule the shared privacy-floor
 * directory; JobsModule the pg-boss retention schedules; PushModule the
 * neutral web-push delivery for the same two opt-in events (M6).
 */
@Module({
  imports: [AuthModule, MembersModule, JobsModule, PushModule],
  controllers: [ConversationsController],
  providers: [ConversationsService, ConversationJobsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
