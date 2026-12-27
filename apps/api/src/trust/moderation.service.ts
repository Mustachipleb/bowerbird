import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import {
  ErrorCodes,
  MEMBER_AFFECTING_ACTIONS,
  type ModerationAction,
  type ModerationReport,
  type ReportStatus,
  type TransparencyMetrics,
} from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { appeals, auditLog, profiles, reports, sessions, users } from "../db/schema.js";
import type { Appeal as AppealRow, Report as ReportRow } from "../db/schema.js";
import type { Appeal, Report } from "@bowerbird/contracts";

/** DB row → wire shape (the service-layer Date→ISO convention). */
function toWireReport(row: ReportRow): Report {
  return {
    id: row.id,
    category: row.category as Report["category"],
    status: row.status as Report["status"],
    createdAt: row.createdAt.toISOString(),
    resolution: row.resolution as Report["resolution"],
    statementOfReason: row.statementOfReason,
    appealStatus: row.appealStatus as Report["appealStatus"],
  };
}

function toWireAppeal(row: AppealRow): Appeal {
  return {
    id: row.id,
    kind: row.kind as Appeal["kind"],
    reportId: row.reportId,
    status: row.status as Appeal["status"],
    details: row.details,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    resolution: row.resolution as Appeal["resolution"],
    statementOfReason: row.statementOfReason,
  };
}

/**
 * Moderation (M5 — DSA Art. 16/17/20): the admin queue, the actions on
 * reports, the appeal/complaint flow and the aggregate transparency
 * metrics. Every action writes the append-only `audit_log` (actor,
 * target, action, payload, timestamp); every action that affects a member
 * (warning/suspension/ban) requires and stores a statement of reason.
 *
 * The queue view is the ONLY shape that carries both member ids, and it
 * is admin-only: members never see each other's reports, and no wire
 * shape here can carry a public count or badge (spec §2.2).
 */
@Injectable()
export class ModerationService {
  constructor(@Inject(DB) private readonly db: Database) {}

  // --- admin: the queue ------------------------------------------------------

  /** The report queue (optionally filtered by status), oldest first. */
  async queue(status?: ReportStatus): Promise<ModerationReport[]> {
    const rows = await this.db
      .select()
      .from(reports)
      .where(status === undefined ? undefined : eq(reports.status, status))
      .orderBy(reports.createdAt);
    return rows.map((row) => ({
      ...toWireReport(row),
      reporterUserId: row.reporterId,
      targetUserId: row.targetUserId,
      details: row.details,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewedByUserId: row.reviewedById,
    }));
  }

  /**
   * Act on a report. `dismiss` closes it; the member-affecting actions
   * (warning/suspension/ban) REQUIRE a statement of reason (DSA Art. 17,
   * enforced here — the wire schema only caps the length); suspension/ban
   * set the user's moderation marker AND revoke their sessions;
   * pause/resume toggle the inviter's invite budget (spec §3.1).
   * Every action writes the audit log.
   */
  async act(
    adminId: string,
    reportId: string,
    action: ModerationAction,
    statementOfReason: string | undefined,
  ): Promise<ModerationReport> {
    const [report] = await this.db.select().from(reports).where(eq(reports.id, reportId)).limit(1);
    if (report === undefined) {
      throw new NotFoundException({ code: ErrorCodes.NOT_FOUND, message: "Not found" });
    }
    // The report-level resolution check: pause/resume invites are
    // user-level budget toggles (spec §3.1) — they never resolve a report,
    // so they may repeat; every report-closing action is one-shot.
    const closesReport = action !== "pause_invites" && action !== "resume_invites";
    if (closesReport && (report.status === "resolved" || report.status === "dismissed")) {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This report has already been reviewed",
      });
    }

    const memberAffecting = (MEMBER_AFFECTING_ACTIONS as readonly string[]).includes(action);
    if (memberAffecting && (statementOfReason === undefined || statementOfReason === "")) {
      throw new HttpException(
        {
          code: ErrorCodes.VALIDATION_FAILED,
          message: "A statement of reason is required for this action",
        },
        400,
      );
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      if (closesReport) {
        await tx
          .update(reports)
          .set({
            status: action === "dismiss" ? "dismissed" : "resolved",
            reviewedAt: now,
            reviewedById: adminId,
            // dismiss stores no resolution — the status says it all.
            resolution: action === "dismiss" ? null : action,
            statementOfReason: statementOfReason ?? null,
          })
          .where(eq(reports.id, reportId));
      }

      if (action === "suspension" || action === "ban") {
        await tx
          .update(users)
          .set(action === "suspension" ? { suspendedAt: now } : { bannedAt: now })
          .where(eq(users.id, report.targetUserId));
        // Revoke the member's sessions: validation would refuse them too,
        // but revocation is revocation (TODO P3-3).
        await tx.delete(sessions).where(eq(sessions.userId, report.targetUserId));
      }
      if (action === "pause_invites") {
        await tx.update(users).set({ invitePaused: true }).where(eq(users.id, report.targetUserId));
      }
      if (action === "resume_invites") {
        await tx
          .update(users)
          .set({ invitePaused: false })
          .where(eq(users.id, report.targetUserId));
      }

      await tx.insert(auditLog).values({
        actorUserId: adminId,
        action: `moderation_${action}`,
        targetType: "report",
        targetId: reportId,
        payload: {
          reportId,
          targetUserId: report.targetUserId,
          statementOfReason: statementOfReason ?? null,
        },
      });
    });

    const [updated] = await this.db.select().from(reports).where(eq(reports.id, reportId)).limit(1);
    if (updated === undefined) {
      throw new Error(`report row vanished after action: ${reportId}`);
    }
    return {
      ...toWireReport(updated),
      reporterUserId: updated.reporterId,
      targetUserId: updated.targetUserId,
      details: updated.details,
      reviewedAt: updated.reviewedAt?.toISOString() ?? null,
      reviewedByUserId: updated.reviewedById,
    };
  }

  // --- appeals & complaints (DSA Art. 20) -------------------------------------

  /** Member appeals a resolution on their OWN report (one appeal each). */
  async appealReport(userId: string, reportId: string, details: string): Promise<Appeal> {
    const [report] = await this.db.select().from(reports).where(eq(reports.id, reportId)).limit(1);
    // Someone else's report — or no report at all — one 404 envelope.
    if (report === undefined || report.reporterId !== userId) {
      throw new NotFoundException({ code: ErrorCodes.NOT_FOUND, message: "Not found" });
    }
    if (
      (report.status !== "resolved" && report.status !== "dismissed") ||
      report.appealStatus !== "none"
    ) {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This report cannot be appealed",
      });
    }

    const [appeal] = await this.db
      .insert(appeals)
      .values({ userId, reportId, kind: "appeal", details })
      .returning();
    if (appeal === undefined) {
      throw new Error(`appeal row vanished: ${reportId}`);
    }
    await this.db
      .update(reports)
      .set({ appealStatus: "submitted", appealedAt: new Date() })
      .where(eq(reports.id, reportId));
    await this.db.insert(auditLog).values({
      actorUserId: userId,
      action: "appeal_filed",
      targetType: "report",
      targetId: reportId,
      payload: { appealId: appeal.id },
    });
    return toWireAppeal(appeal);
  }

  /** Member files a complaint about the service itself (no report). */
  async fileComplaint(userId: string, details: string): Promise<Appeal> {
    const [appeal] = await this.db
      .insert(appeals)
      .values({ userId, kind: "complaint", details })
      .returning();
    if (appeal === undefined) {
      throw new Error("appeal row vanished");
    }
    await this.db.insert(auditLog).values({
      actorUserId: userId,
      action: "complaint_filed",
      targetType: "appeal",
      targetId: appeal.id,
      payload: {},
    });
    return toWireAppeal(appeal);
  }

  /** The member's OWN appeals/complaints, newest first. */
  async listOwnAppeals(userId: string): Promise<Appeal[]> {
    const rows = await this.db
      .select()
      .from(appeals)
      .where(eq(appeals.userId, userId))
      .orderBy(desc(appeals.createdAt));
    return rows.map(toWireAppeal);
  }

  /** The admin appeal/complaint queue, newest first. */
  async listAppeals(): Promise<Appeal[]> {
    const rows = await this.db.select().from(appeals).orderBy(desc(appeals.createdAt));
    return rows.map(toWireAppeal);
  }

  /**
   * Resolve an appeal/complaint: upheld or rejected, WITH a statement of
   * reason (Art. 17/20 — the member is told the outcome and why). An
   * upheld report-appeal syncs the report's fast-path status.
   */
  async resolveAppeal(
    adminId: string,
    appealId: string,
    status: "upheld" | "rejected",
    statementOfReason: string,
  ): Promise<Appeal> {
    const [appeal] = await this.db.select().from(appeals).where(eq(appeals.id, appealId)).limit(1);
    if (appeal === undefined) {
      throw new NotFoundException({ code: ErrorCodes.NOT_FOUND, message: "Not found" });
    }
    if (appeal.status !== "submitted") {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: "This appeal has already been resolved",
      });
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(appeals)
        .set({
          status,
          reviewedAt: now,
          reviewedById: adminId,
          statementOfReason,
        })
        .where(eq(appeals.id, appealId));
      if (appeal.reportId !== null) {
        await tx
          .update(reports)
          .set({ appealStatus: status })
          .where(eq(reports.id, appeal.reportId));
      }
      await tx.insert(auditLog).values({
        actorUserId: adminId,
        action: `appeal_${status}`,
        targetType: "appeal",
        targetId: appealId,
        payload: {
          appealId,
          kind: appeal.kind,
          reportId: appeal.reportId,
          statementOfReason,
        },
      });
    });

    const [updated] = await this.db.select().from(appeals).where(eq(appeals.id, appealId)).limit(1);
    if (updated === undefined) {
      throw new Error(`appeal row vanished: ${appealId}`);
    }
    return toWireAppeal(updated);
  }

  // --- the affected member's view (DSA Art. 17) --------------------------------

  /**
   * Reports filed AGAINST this member that produced a member-affecting
   * resolution (warning/suspension/ban): the resolution + statement of
   * reason they are owed. No reporter identity, no report details — the
   * wire shape cannot carry them.
   */
  async listNotices(userId: string): Promise<Report[]> {
    const rows = await this.db
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.targetUserId, userId),
          sql`${reports.resolution} IN ('warning', 'suspension', 'ban')`,
        ),
      )
      .orderBy(desc(reports.createdAt));
    return rows.map(toWireReport);
  }

  // --- transparency (aggregate only — DSA Art. 15 / spec §5) --------------------

  /**
   * The calendar-year aggregates for the transparency page: moderation
   * volume, outcomes, response times and the spec §5 gender-balance
   * share. Every field is an aggregate — no per-member data exists in
   * this shape (the contract enforces it).
   */
  async transparencyMetrics(): Promise<TransparencyMetrics> {
    const year = new Date().getUTCFullYear();
    const periodStart = new Date(Date.UTC(year, 0, 1));
    const periodEnd = new Date(Date.UTC(year + 1, 0, 1));

    const reportRows = await this.db
      .select({
        status: reports.status,
        resolution: reports.resolution,
        createdAt: reports.createdAt,
        reviewedAt: reports.reviewedAt,
      })
      .from(reports)
      .where(and(gte(reports.createdAt, periodStart), lt(reports.createdAt, periodEnd)));

    const appealRows = await this.db
      .select({ status: appeals.status, createdAt: appeals.createdAt })
      .from(appeals)
      .where(and(gte(appeals.createdAt, periodStart), lt(appeals.createdAt, periodEnd)));

    const balanceRows = await this.db
      .select({ gender: profiles.gender })
      .from(users)
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .where(isNull(users.deletedAt));

    const counts = { warning: 0, suspension: 0, ban: 0, pauseInvites: 0, resumeInvites: 0 };
    for (const row of reportRows) {
      if (row.resolution === "warning") counts.warning += 1;
      else if (row.resolution === "suspension") counts.suspension += 1;
      else if (row.resolution === "ban") counts.ban += 1;
      else if (row.resolution === "pause_invites") counts.pauseInvites += 1;
      else if (row.resolution === "resume_invites") counts.resumeInvites += 1;
    }

    const genderBalance = { women: 0, men: 0, nonbinary: 0, undisclosed: 0 };
    for (const row of balanceRows) {
      if (row.gender === "woman") genderBalance.women += 1;
      else if (row.gender === "man") genderBalance.men += 1;
      else if (row.gender === "nonbinary") genderBalance.nonbinary += 1;
      else genderBalance.undisclosed += 1;
    }

    // Median days from filing to first admin review (null with no data).
    const responseDays = reportRows
      .flatMap((row) =>
        row.reviewedAt === null
          ? []
          : [(row.reviewedAt.getTime() - row.createdAt.getTime()) / 86_400_000],
      )
      .sort((a, b) => a - b);
    let medianFirstResponseDays: number | null = null;
    if (responseDays.length > 0) {
      const mid = Math.floor(responseDays.length / 2);
      medianFirstResponseDays =
        responseDays.length % 2 === 1
          ? (responseDays[mid] as number)
          : ((responseDays[mid - 1] as number) + (responseDays[mid] as number)) / 2;
    }

    return {
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-12-31`,
      reportsReceived: reportRows.length,
      reportsResolved: reportRows.filter((row) => row.status === "resolved").length,
      reportsDismissed: reportRows.filter((row) => row.status === "dismissed").length,
      moderationActions: counts,
      appealsReceived: appealRows.length,
      appealsUpheld: appealRows.filter((row) => row.status === "upheld").length,
      medianFirstResponseDays,
      genderBalance,
    };
  }
}
