import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  appealListSchema,
  appealRequestSchema,
  appealSchema,
  blockRequestSchema,
  complaintRequestSchema,
  moderationNoticeListSchema,
  reportListSchema,
  reportRequestSchema,
  reportSchema,
  type Appeal,
  type AppealList,
  type AppealRequest,
  type BlockRequest,
  type ComplaintRequest,
  type ModerationNoticeList,
  type Report,
  type ReportList,
  type ReportRequest,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { ModerationService } from "./moderation.service.js";
import { ReportsService } from "./reports.service.js";
import { SafetyService } from "./safety.service.js";

/**
 * Trust endpoints (M5, spec §3) — session-guarded and self-scoped.
 *
 * Blocks: idempotent in both directions, no body on unblock. A block is
 * bilateral-hiding and the response carries nothing about the target's
 * state (no leakage — the wire shape cannot express one).
 *
 * Reports: notice-and-action (DSA Art. 16). Filing is rate-limited hard
 * (5/hour per member — abuse of the reporting flow is itself abuse) and
 * the member sees only their OWN reports (status + statement of reason);
 * there is no endpoint that could carry a count or a badge (spec §2.2).
 */
@Controller("me")
@UseGuards(SessionGuard)
export class TrustController {
  constructor(
    private readonly safety: SafetyService,
    private readonly reports: ReportsService,
    private readonly moderation: ModerationService,
  ) {}

  /** Block a member (idempotent). No content — nothing to confirm on the wire. */
  @Post("blocks")
  @HttpCode(204)
  async block(
    @CurrentUser() user: User,
    @Body(new ZodPipe(blockRequestSchema)) body: BlockRequest,
  ): Promise<void> {
    await this.safety.block(user.id, body.userId);
  }

  /** Unblock a member (idempotent — unblocking a stranger is a no-op). */
  @Delete("blocks/:userId")
  @HttpCode(204)
  async unblock(@CurrentUser() user: User, @Param("userId") userId: string): Promise<void> {
    await this.safety.unblock(user.id, userId);
  }

  /**
   * File a report against a member (notice-and-action). Hard rate limit:
   * the reporting flow is a safety tool, not a hammer. The response is the
   * report's own row — status `pending` until an admin reviews it.
   */
  @Post("reports")
  @HttpCode(201)
  @Throttle({ default: { ttl: 3_600_000, limit: 5 } })
  async createReport(
    @CurrentUser() user: User,
    @Body(new ZodPipe(reportRequestSchema)) body: ReportRequest,
  ): Promise<Report> {
    return reportSchema.parse(
      await this.reports.create(user.id, body.targetUserId, body.category, body.details),
    );
  }

  /** The member's OWN reports, newest first. Never anyone else's, never a count. */
  @Get("reports")
  async listReports(@CurrentUser() user: User): Promise<ReportList> {
    return reportListSchema.parse({ reports: await this.reports.listOwn(user.id) });
  }

  /**
   * Appeal a resolution on the member's OWN report (DSA Art. 20 — one
   * appeal per report, while the outcome is fresh). Someone else's report
   * is the same generic 404 as no report at all.
   */
  @Post("reports/:id/appeal")
  @HttpCode(201)
  async appealReport(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body(new ZodPipe(appealRequestSchema)) body: AppealRequest,
  ): Promise<Appeal> {
    return appealSchema.parse(await this.moderation.appealReport(user.id, id, body.details));
  }

  /** File a complaint about the service itself (no report needed). */
  @Post("appeals")
  @HttpCode(201)
  async fileComplaint(
    @CurrentUser() user: User,
    @Body(new ZodPipe(complaintRequestSchema)) body: ComplaintRequest,
  ): Promise<Appeal> {
    return appealSchema.parse(await this.moderation.fileComplaint(user.id, body.details));
  }

  /** The member's OWN appeals/complaints, newest first. */
  @Get("appeals")
  async listAppeals(@CurrentUser() user: User): Promise<AppealList> {
    return appealListSchema.parse({ appeals: await this.moderation.listOwnAppeals(user.id) });
  }

  /**
   * The member's notices: reports filed AGAINST them that produced a
   * member-affecting resolution (warning/suspension/ban) — the resolution
   * + statement of reason they are owed (DSA Art. 17). No reporter
   * identity, no report details: the wire shape cannot carry them.
   */
  @Get("moderation-notices")
  async listNotices(@CurrentUser() user: User): Promise<ModerationNoticeList> {
    return moderationNoticeListSchema.parse({
      notices: await this.moderation.listNotices(user.id),
    });
  }
}
