import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, isNull, or } from "drizzle-orm";
import { ErrorCodes } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { auditLog, blocks, users } from "../db/schema.js";
import { ConversationsService } from "../conversations/conversations.service.js";

/**
 * Safety (M5, spec §3): blocks and their consequences.
 *
 * A block is **bilateral-hiding**: neither member appears in the other's
 * introductions, interest rounds or messages — and the block itself is
 * never revealed to the blocked member. The graceful absence IS the
 * behavior: there is no "blocked you" state anywhere in the protocol
 * (contracts `trust.ts` has no such field), so there is nothing to leak.
 *
 * Blocking also closes any existing conversation between the pair,
 * neutrally — the same graceful template a member-initiated close uses.
 * A block never surfaces as a blame or a reason (spec §4.5 posture).
 *
 * The service is the single write path for blocks; the read paths
 * (eligibility, day-set reads, interest rounds, message sends) resolve
 * the symmetric set from the `blocks` table. Unblocking removes the row;
 * a conversation closed by a block stays closed (an ending is an ending —
 * restore is a member action, and unblock is not one).
 */
@Injectable()
export class SafetyService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly conversations: ConversationsService,
  ) {}

  /**
   * Block a member (idempotent — blocking twice is a no-op). The target
   * must exist and be active: "unknown", "erased" and "suspended/banned"
   * share one 404 envelope (no enumeration — the interests/photos
   * posture). Self-blocking is rejected (there is nobody to hide from).
   */
  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) {
      throw new BadRequestException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: "You cannot block yourself",
      });
    }
    const [target] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, blockedId),
          isNull(users.deletedAt),
          isNull(users.suspendedAt),
          isNull(users.bannedAt),
        ),
      )
      .limit(1);
    if (target === undefined) {
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "This member is not available",
      });
    }

    const inserted = await this.db
      .insert(blocks)
      .values({ blockerId, blockedId })
      .onConflictDoNothing()
      .returning({ id: blocks.id });

    // Audit trail: a safety-relevant member action (append-only, and the
    // payload never carries a reason — blocks require none). A re-block of
    // an existing pair writes nothing (idempotent — one row, one entry).
    if (inserted.length > 0) {
      await this.db.insert(auditLog).values({
        actorUserId: blockerId,
        action: "block_created",
        targetType: "user",
        targetId: blockedId,
        payload: {},
      });
    }

    // An existing conversation between the pair ends neutrally — the same
    // graceful close a member taps, with the same template (no "blocked"
    // variant exists, so the close can never read as blame or reason).
    await this.conversations.closeForPair(blockerId, blockedId);
  }

  /** Unblock a member (idempotent — unblocking a stranger is a no-op). */
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    const deleted = await this.db
      .delete(blocks)
      .where(and(eq(blocks.blockerId, blockerId), eq(blocks.blockedId, blockedId)))
      .returning({ id: blocks.id });
    if (deleted.length > 0) {
      await this.db.insert(auditLog).values({
        actorUserId: blockerId,
        action: "block_removed",
        targetType: "user",
        targetId: blockedId,
        payload: {},
      });
    }
  }

  /** True when either direction is blocked. */
  async isBlockedBetween(a: string, b: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: blocks.id })
      .from(blocks)
      .where(
        or(
          and(eq(blocks.blockerId, a), eq(blocks.blockedId, b)),
          and(eq(blocks.blockerId, b), eq(blocks.blockedId, a)),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  /**
   * The symmetric blocked set for one viewer: everyone the viewer blocked
   * plus everyone who blocked the viewer. Both directions hide — the
   * blocked member never appears in the blocker's world, and the blocker
   * never appears in the blocked member's world (graceful absence; the
   * absence is never explained).
   */
  async blockedSetForViewer(userId: string): Promise<Set<string>> {
    const rows = await this.db
      .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
      .from(blocks)
      .where(or(eq(blocks.blockerId, userId), eq(blocks.blockedId, userId)));
    const set = new Set<string>();
    for (const row of rows) {
      set.add(row.blockerId === userId ? row.blockedId : row.blockerId);
    }
    return set;
  }

  /**
   * Every block pair (for daily-set generation: the scheduler resolves the
   * symmetric set per viewer from this). Small at beta scale; the index
   * serves the per-viewer reads.
   */
  async loadAllBlockPairs(): Promise<Array<{ blockerId: string; blockedId: string }>> {
    return this.db
      .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
      .from(blocks);
  }
}
