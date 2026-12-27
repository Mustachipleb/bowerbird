import { Module } from "@nestjs/common";

import { ConversationsModule } from "../conversations/conversations.module.js";

import { SafetyService } from "./safety.service.js";

/**
 * Trust & safety (M5, spec §3): blocks and their consequences — the
 * safety half of the milestone. The report/moderation machinery (queue,
 * actions, statements of reason, appeals, transparency) arrives with the
 * admin surface; the block service is the piece M3 eligibility and M4
 * messaging wire into (blocked pairs cannot be introduced, say yes or
 * message; a block closes any existing conversation neutrally).
 *
 * ConversationsModule: blocking closes the pair's conversation through
 * ConversationsService.closeForPair. MatchingModule injects this module —
 * the dependency runs one way (matching → trust → conversations →
 * members), so there is no cycle.
 */
@Module({
  imports: [ConversationsModule],
  providers: [SafetyService],
  exports: [SafetyService],
})
export class TrustModule {}
