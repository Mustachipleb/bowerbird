import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from "@nestjs/common";
import {
  appealListSchema,
  appealResolutionRequestSchema,
  appealSchema,
  moderationActionRequestSchema,
  moderationReportListQuerySchema,
  moderationReportListSchema,
  moderationReportSchema,
  type Appeal,
  type AppealList,
  type AppealResolutionRequest,
  type ModerationActionRequest,
  type ModerationReport,
  type ModerationReportList,
  type ModerationReportListQuery,
} from "@bowerbird/contracts";

import { AdminGuard } from "../common/admin.guard.js";
import { CurrentUser } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { ModerationService } from "./moderation.service.js";

/**
 * Admin moderation endpoints (M5 — DSA Art. 16/17/20), behind
 * {@link AdminGuard}: session + `role = "admin"` (member → 403, anonymous
 * → 401). The queue view is the only shape that carries both member ids —
 * internal, and never rendered on any member surface.
 *
 * Every action writes the append-only audit log (the service owns that);
 * member-affecting actions require a statement of reason.
 */
@Controller("admin")
@UseGuards(AdminGuard)
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  /** The report queue (oldest first; `?status=` filters). */
  @Get("reports")
  async queue(
    @Query(new ZodPipe(moderationReportListQuerySchema)) query: ModerationReportListQuery,
  ): Promise<ModerationReportList> {
    return moderationReportListSchema.parse({
      reports: await this.moderation.queue(query.status),
    });
  }

  /** Act on a report: dismiss / warning / suspension / ban / pause|resume invites. */
  @Post("reports/:id/action")
  @HttpCode(200)
  async act(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body(new ZodPipe(moderationActionRequestSchema)) body: ModerationActionRequest,
  ): Promise<ModerationReport> {
    return moderationReportSchema.parse(
      await this.moderation.act(user.id, id, body.action, body.statementOfReason),
    );
  }

  /** The appeal/complaint queue (newest first). */
  @Get("appeals")
  async appeals(): Promise<AppealList> {
    return appealListSchema.parse({ appeals: await this.moderation.listAppeals() });
  }

  /** Resolve an appeal/complaint: upheld or rejected + statement of reason. */
  @Post("appeals/:id/action")
  @HttpCode(200)
  async resolveAppeal(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body(new ZodPipe(appealResolutionRequestSchema)) body: AppealResolutionRequest,
  ): Promise<Appeal> {
    return appealSchema.parse(
      await this.moderation.resolveAppeal(user.id, id, body.status, body.statementOfReason),
    );
  }
}
