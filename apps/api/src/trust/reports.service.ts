import { HttpException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, isNull } from "drizzle-orm";
import { ErrorCodes, type ReportCategory } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { auditLog, reports, users } from "../db/schema.js";
import type { Report as ReportRow } from "../db/schema.js";
import type { Report as ReportWire } from "@bowerbird/contracts";

/** DB row → wire shape (the service-layer Date→ISO convention). */
function toWireReport(row: ReportRow): ReportWire {
  return {
    id: row.id,
    category: row.category as ReportWire["category"],
    status: row.status as ReportWire["status"],
    createdAt: row.createdAt.toISOString(),
    resolution: row.resolution as ReportWire["resolution"],
    statementOfReason: row.statementOfReason,
    appealStatus: row.appealStatus as ReportWire["appealStatus"],
  };
}

/**
 * Reports (M5 — DSA Art. 16 notice-and-action): the member-facing half of
 * the moderation machinery. A report is INTERNAL — the reported member
 * never sees it and the reporter's identity never crosses to them; the
 * reporter sees only their own status + statement of reason (the wire
 * shapes cannot carry counts or badges — spec §2.2).
 *
 * Filing is generous on purpose: a report must never be impossible to
 * file (the category set is closed but "other" exists), rate-limited per
 * member at the controller, and every filing lands in the admin queue
 * (status `pending`) plus the append-only audit log.
 */
@Injectable()
export class ReportsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * File a report against a member. The target must exist and be active —
   * "unknown" and "erased" share one 404 envelope (no enumeration; the
   * interests/photos posture). Self-reports are rejected: there is nobody
   * to report (validation, not a secret).
   */
  async create(
    reporterId: string,
    targetUserId: string,
    category: ReportCategory,
    details: string | undefined,
  ): Promise<ReportWire> {
    if (reporterId === targetUserId) {
      throw new HttpException(
        { code: ErrorCodes.VALIDATION_FAILED, message: "You cannot report yourself" },
        400,
      );
    }
    const [target] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, targetUserId),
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

    const [row] = await this.db
      .insert(reports)
      .values({ reporterId, targetUserId, category, details: details ?? null })
      .returning();
    if (row === undefined) {
      // Unreachable — a plain insert with RETURNING always yields a row.
      throw new Error(`report row vanished for reporter ${reporterId}`);
    }

    // Audit trail: the filing is a safety-relevant member action. The
    // details stay out of the payload — the report row IS the record.
    await this.db.insert(auditLog).values({
      actorUserId: reporterId,
      action: "report_filed",
      targetType: "user",
      targetId: targetUserId,
      payload: { reportId: row.id, category },
    });

    return toWireReport(row);
  }

  /** The member's OWN reports, newest first. Never anyone else's. */
  async listOwn(reporterId: string): Promise<ReportWire[]> {
    const rows = await this.db
      .select()
      .from(reports)
      .where(eq(reports.reporterId, reporterId))
      .orderBy(desc(reports.createdAt));
    return rows.map(toWireReport);
  }
}
