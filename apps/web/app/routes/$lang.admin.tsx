import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  MEMBER_AFFECTING_ACTIONS,
  type Appeal,
  type Locale,
  type ModerationAction,
  type ModerationReport,
} from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { AdminShell } from "~/components/shell/AdminShell";

/**
 * The admin moderation surface (M5 — DSA Art. 16/17/20, TODO P3-3): the
 * report queue + actions and the appeal/complaint queue, role-gated
 * (the API's AdminGuard is the truth; this page hides the nav from
 * members). Internal by design: the queue carries both member ids and the
 * report details — never rendered on any member surface.
 *
 * Every action that affects a member (warning/suspension/ban) requires a
 * statement of reason (the API enforces it; the form requires it too).
 */
export default function AdminPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {(session) =>
        session.role === "admin" ? (
          <AdminShell locale={locale}>
            <AdminContent />
          </AdminShell>
        ) : (
          <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
            <h1 className="font-serif text-h1 text-ink">Bowerbird</h1>
            <p role="alert" className="text-small text-oxblood">
              <AdminNotAdmin />
            </p>
          </main>
        )
      }
    </RequireSession>
  );
}

function AdminNotAdmin() {
  const { t } = useTranslation();
  return <>{t("admin.notAdmin")}</>;
}

const ACTIONS: ModerationAction[] = [
  "dismiss",
  "warning",
  "suspension",
  "ban",
  "pause_invites",
  "resume_invites",
];

function AdminContent() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const reportsQuery = useQuery({
    queryKey: ["admin/reports"],
    queryFn: () => api.listReportQueue(),
  });
  const appealsQuery = useQuery({
    queryKey: ["admin/appeals"],
    queryFn: () => api.listAppealQueue(),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin/reports"] });
    void queryClient.invalidateQueries({ queryKey: ["admin/appeals"] });
  };

  const actionMutation = useMutation({
    mutationFn: (vars: {
      reportId: string;
      action: ModerationAction;
      statementOfReason?: string;
    }) => api.actOnReport(vars.reportId, vars.action, vars.statementOfReason),
    onSuccess: invalidate,
  });

  const resolveMutation = useMutation({
    mutationFn: (vars: { appealId: string; status: "upheld" | "rejected"; statement: string }) =>
      api.resolveAppeal(vars.appealId, vars.status, vars.statement),
    onSuccess: invalidate,
  });

  const reports: ModerationReport[] = reportsQuery.data?.reports ?? [];
  const appeals = appealsQuery.data?.appeals ?? [];

  return (
    <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-4">
        <h1 className="font-serif text-h1 text-balance text-ink">{t("admin.title")}</h1>
        <p className="text-small text-ink-muted">{t("admin.intro")}</p>
      </header>

      {/* --- report queue ----------------------------------------------------- */}
      <section aria-labelledby="admin-reports-heading" className="flex flex-col gap-3">
        <h2 id="admin-reports-heading" className="font-serif text-h2 text-ink">
          {t("admin.queueTitle")}
        </h2>
        {reportsQuery.isLoading ? (
          <p className="text-small text-ink-muted">{t("admin.loading")}</p>
        ) : reportsQuery.isError ? (
          <p role="alert" className="text-small text-oxblood">
            {t("errors.generic")}
          </p>
        ) : reports.length === 0 ? (
          <p className="text-small text-ink-muted">{t("admin.queueEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {reports.map((report) => (
              <ReportCard
                key={report.id}
                report={report}
                pending={
                  actionMutation.isPending && actionMutation.variables?.reportId === report.id
                }
                error={actionMutation.isError && actionMutation.variables?.reportId === report.id}
                onAct={(action, statement) =>
                  actionMutation.mutate({
                    reportId: report.id,
                    action,
                    statementOfReason: statement,
                  })
                }
              />
            ))}
          </ul>
        )}
      </section>

      {/* --- appeal/complaint queue ------------------------------------------- */}
      <section aria-labelledby="admin-appeals-heading" className="flex flex-col gap-3">
        <h2 id="admin-appeals-heading" className="font-serif text-h2 text-ink">
          {t("admin.appealQueueTitle")}
        </h2>
        {appealsQuery.isLoading ? (
          <p className="text-small text-ink-muted">{t("admin.loading")}</p>
        ) : appealsQuery.isError ? (
          <p role="alert" className="text-small text-oxblood">
            {t("errors.generic")}
          </p>
        ) : appeals.length === 0 ? (
          <p className="text-small text-ink-muted">{t("admin.appealQueueEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {appeals.map((appeal) => (
              <AppealCard
                key={appeal.id}
                appeal={appeal}
                pending={
                  resolveMutation.isPending && resolveMutation.variables?.appealId === appeal.id
                }
                error={resolveMutation.isError && resolveMutation.variables?.appealId === appeal.id}
                onResolve={(status, statement) =>
                  resolveMutation.mutate({ appealId: appeal.id, status, statement })
                }
              />
            ))}
          </ul>
        )}
      </section>

      <footer className="border-t border-rule pt-6">
        <Link
          to={`/${i18n.language}/account`}
          className="text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("admin.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}

/** One queue entry + its action form (statement required when member-affecting). */
function ReportCard({
  report,
  pending,
  error,
  onAct,
}: {
  report: ModerationReport;
  pending: boolean;
  error: boolean;
  onAct: (action: ModerationAction, statement?: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [action, setAction] = useState<ModerationAction>("dismiss");
  const [statement, setStatement] = useState("");

  const memberAffecting = (MEMBER_AFFECTING_ACTIONS as readonly string[]).includes(action);
  const reviewed = report.status === "resolved" || report.status === "dismissed";

  return (
    <li className="flex flex-col gap-3 rounded-card border border-rule bg-surface p-4 text-small">
      <p className="font-medium">
        {t(`safety.category.${report.category}`)} ·{" "}
        {new Date(report.createdAt).toLocaleDateString(i18n.language)} · {report.status}
      </p>
      {/* Internal view — the only surface that may carry both member ids. */}
      <p className="text-ink-muted">
        {t("admin.reporterLabel")}: <code className="text-xs">{report.reporterUserId}</code>
        {" · "}
        {t("admin.targetLabel")}: <code className="text-xs">{report.targetUserId}</code>
      </p>
      {report.details !== null && (
        <p className="whitespace-pre-wrap rounded-field bg-panel p-2 text-ink">
          {report.details}
        </p>
      )}
      {reviewed ? (
        <p className="text-ink-muted">
          {t(`safety.resolution.${report.resolution ?? "dismiss"}`)}
          {report.statementOfReason !== null && <> — {report.statementOfReason}</>}
        </p>
      ) : (
        <form
          className="flex flex-col gap-3 border-t border-rule pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (memberAffecting && statement.trim() === "") return;
            onAct(action, memberAffecting ? statement.trim() : undefined);
          }}
        >
          <label htmlFor={`action-${report.id}`} className="text-small font-medium text-ink">
            {t("admin.actionLabel")}
          </label>
          <select
            id={`action-${report.id}`}
            value={action}
            onChange={(event) => setAction(event.target.value as ModerationAction)}
            className="w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay"
          >
            {ACTIONS.map((value) => (
              <option key={value} value={value}>
                {t(`safety.resolution.${value}`)}
              </option>
            ))}
          </select>
          {memberAffecting && (
            <>
              <label htmlFor={`statement-${report.id}`} className="text-small font-medium text-ink">
                {t("admin.statementLabel")}
              </label>
              <textarea
                id={`statement-${report.id}`}
                value={statement}
                onChange={(event) => setStatement(event.target.value)}
                rows={2}
                required
                className="w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay"
              />
            </>
          )}
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? t("admin.applying") : t("admin.actionSubmit")}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-small text-oxblood">
              {t("admin.actionError")}
            </p>
          )}
        </form>
      )}
    </li>
  );
}

/** One appeal/complaint entry + its resolution form (statement always required). */
function AppealCard({
  appeal,
  pending,
  error,
  onResolve,
}: {
  appeal: Appeal;
  pending: boolean;
  error: boolean;
  onResolve: (status: "upheld" | "rejected", statement: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [statement, setStatement] = useState("");

  return (
    <li className="flex flex-col gap-3 rounded-card border border-rule bg-surface p-4 text-small">
      <p className="font-medium">
        {appeal.kind === "appeal" ? t("admin.appealKind") : t("admin.complaintKind")} ·{" "}
        {new Date(appeal.createdAt).toLocaleDateString(i18n.language)} · {appeal.status}
      </p>
      <p className="whitespace-pre-wrap rounded-field bg-panel p-2 text-ink">
        {appeal.details}
      </p>
      {appeal.status !== "submitted" ? (
        <p className="text-ink-muted">
          {appeal.status === "upheld" ? t("admin.upheld") : t("admin.rejected")}
          {appeal.statementOfReason !== null && <> — {appeal.statementOfReason}</>}
        </p>
      ) : (
        <form
          className="flex flex-col gap-3 border-t border-rule pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (statement.trim() === "") return;
            // Two buttons set the status through a data attribute on the form.
            const status = (
              (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
            )?.dataset.status as "upheld" | "rejected" | undefined;
            if (status === undefined) return;
            onResolve(status, statement.trim());
          }}
        >
          <label htmlFor={`appeal-statement-${appeal.id}`} className="text-small font-medium text-ink">
            {t("admin.appealStatementLabel")}
          </label>
          <textarea
            id={`appeal-statement-${appeal.id}`}
            value={statement}
            onChange={(event) => setStatement(event.target.value)}
            rows={2}
            required
            className="w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay"
          />
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              name="status"
              value="upheld"
              data-status="upheld"
              disabled={pending}
            >
              {t("admin.uphold")}
            </Button>
            <Button
              type="submit"
              name="status"
              value="rejected"
              data-status="rejected"
              variant="secondary"
              disabled={pending}
            >
              {t("admin.reject")}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-small text-oxblood">
              {t("admin.actionError")}
            </p>
          )}
        </form>
      )}
    </li>
  );
}
