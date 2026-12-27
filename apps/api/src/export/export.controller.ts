import { Controller, Delete, Get, HttpCode, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import type { ExportData } from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import type { User } from "../db/schema.js";

import { ExportService } from "./export.service.js";

/**
 * Data-rights endpoints (M5, TODO P3-4 — GDPR Art. 15/17): the member's
 * full export as downloadable JSON, and irreversible account erasure.
 *
 * Both are self-scoped (the session IS the scope) and throttled hard —
 * the export embeds photo bytes and the erase is destructive; neither is
 * a hot path. The erase response is a bare 204: the session rows are
 * gone, so every later call with the same cookie is a plain 401.
 */
@Controller("me")
@UseGuards(SessionGuard)
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  /** Everything the product holds about the member (contracts `exportSchema`). */
  @Get("export")
  @Throttle({ default: { ttl: 3_600_000, limit: 3 } })
  async exportData(@CurrentUser() user: User): Promise<ExportData> {
    return this.exportService.exportFor(user.id);
  }

  /** Erase the account (GDPR Art. 17). Irreversible; 204, session dead. */
  @Delete()
  @HttpCode(204)
  @Throttle({ default: { ttl: 3_600_000, limit: 3 } })
  async erase(@CurrentUser() user: User): Promise<void> {
    await this.exportService.erase(user.id);
  }
}
