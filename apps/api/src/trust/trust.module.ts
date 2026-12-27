import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";

import { ModerationController } from "./moderation.controller.js";
import { ModerationService } from "./moderation.service.js";
import { ReportsService } from "./reports.service.js";
import { SafetyService } from "./safety.service.js";
import { TransparencyController } from "./transparency.controller.js";
import { TrustController } from "./trust.controller.js";

/**
 * Trust & safety (M5, spec §3): blocks and their consequences, the
 * member-facing notice-and-action report flow (DSA Art. 16), the admin
 * moderation queue + actions (Art. 17 statements of reason) and the
 * appeal/complaint flow (Art. 20), plus the aggregate transparency
 * endpoint (Art. 15 — public, aggregates only).
 *
 * ConversationsModule: blocking closes the pair's conversation through
 * ConversationsService.closeForPair. AuthModule brings SessionsService
 * (the SessionGuard the trust endpoints run behind; AdminGuard the
 * moderation ones). MatchingModule injects this module — the dependency
 * runs one way (matching → trust → conversations → members), so there is
 * no cycle.
 */
@Module({
  imports: [AuthModule, ConversationsModule],
  controllers: [TrustController, ModerationController, TransparencyController],
  providers: [SafetyService, ReportsService, ModerationService],
  exports: [SafetyService, ReportsService, ModerationService],
})
export class TrustModule {}
