import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";

import { ReportsService } from "./reports.service.js";
import { SafetyService } from "./safety.service.js";
import { TrustController } from "./trust.controller.js";

/**
 * Trust & safety (M5, spec §3): blocks and their consequences, plus the
 * member-facing notice-and-action report flow (DSA Art. 16). The
 * moderation machinery (admin queue, actions, statements of reason,
 * appeals, transparency) builds on this in P3-3.
 *
 * ConversationsModule: blocking closes the pair's conversation through
 * ConversationsService.closeForPair. AuthModule brings SessionsService
 * (the SessionGuard the trust endpoints run behind). MatchingModule
 * injects this module — the dependency runs one way
 * (matching → trust → conversations → members), so there is no cycle.
 */
@Module({
  imports: [AuthModule, ConversationsModule],
  controllers: [TrustController],
  providers: [SafetyService, ReportsService],
  exports: [SafetyService, ReportsService],
})
export class TrustModule {}
