import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Appeal, Report } from "@bowerbird/contracts";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";

/**
 * The trust & safety section of the account page (M5, spec §3): the
 * member's OWN reports + their status, the notices they are owed when a
 * report against them produced a member-affecting resolution (DSA Art.
 * 17 — statement of reason), their appeals/complaints (DSA Art. 20) and
 * the complaint form — the single point of contact for the service.
 *
 * Reports are internal: the member they reported never sees them, and no
 * report counts are ever public (spec §2.2). This list can only ever show
 * the member's own rows.
 */
export function TrustSection() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const reportsQuery = useQuery({
    queryKey: ["me/reports"],
    queryFn: () => api.listMyReports(),
  });
  const noticesQuery = useQuery({
    queryKey: ["me/moderation-notices"],
    queryFn: () => api.listModerationNotices(),
  });
  const appealsQuery = useQuery({
    queryKey: ["me/appeals"],
    queryFn: () => api.listMyAppeals(),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["me/reports"] });
    void queryClient.invalidateQueries({ queryKey: ["me/appeals"] });
  };

  const appealMutation = useMutation({
    mutationFn: (vars: { reportId: string; details: string }) =>
      api.appealReport(vars.reportId, vars.details),
    onSuccess: invalidate,
  });

  const complaintMutation = useMutation({
    mutationFn: (details: string) => api.fileComplaint(details),
    onSuccess: invalidate,
  });

  const reports: Report[] = reportsQuery.data?.reports ?? [];
  const notices: Report[] = noticesQuery.data?.notices ?? [];
  const appeals: Appeal[] = appealsQuery.data?.appeals ?? [];

  return (
    <section aria-labelledby="trust-heading" className="flex flex-col gap-4">
      <h2 id="trust-heading" className="font-serif text-h2 text-ink">
        {t("safety.title")}
      </h2>
      <p className="text-small text-ink-muted">{t("safety.reportsIntro")}</p>

      {/* --- reports you filed ------------------------------------------------ */}
      {reportsQuery.isLoading ? (
        <p className="text-small text-ink-muted">{t("safety.reportsLoading")}</p>
      ) : reportsQuery.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : reports.length === 0 ? (
        <p className="text-small text-ink-muted">{t("safety.reportsEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((report) => (
            <ReportItem
              key={report.id}
              report={report}
              appealPending={
                appealMutation.isPending && appealMutation.variables?.reportId === report.id
              }
              appealError={
                appealMutation.isError && appealMutation.variables?.reportId === report.id
              }
              onAppeal={(details) => appealMutation.mutate({ reportId: report.id, details })}
            />
          ))}
        </ul>
      )}

      {/* --- decisions affecting you (DSA Art. 17) ---------------------------- */}
      {notices.length > 0 && (
        <div className="flex flex-col gap-3 border-t border-rule pt-4">
          <h3 className="font-medium">{t("safety.noticesTitle")}</h3>
          <ul className="flex flex-col gap-3">
            {notices.map((notice) => (
              <li key={notice.id} className="rounded-card border border-rule bg-surface p-3 text-small">
                <p className="text-ink-muted">
                  {t(`safety.status.${notice.status}`)}
                  {notice.resolution !== null && (
                    <> · {t(`safety.resolution.${notice.resolution}`)}</>
                  )}
                </p>
                {notice.statementOfReason !== null && (
                  <p className="mt-2 rounded-field bg-panel p-2 text-ink">
                    {t("safety.statementLabel")}: {notice.statementOfReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* --- your appeals & complaints (DSA Art. 20) -------------------------- */}
      <div className="flex flex-col gap-3 border-t border-rule pt-4">
        <h3 className="font-medium">{t("safety.appealsTitle")}</h3>
        {appealsQuery.isLoading ? (
          <p className="text-small text-ink-muted">{t("safety.appealsLoading")}</p>
        ) : appeals.length === 0 ? (
          <p className="text-small text-ink-muted">{t("safety.appealsEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {appeals.map((appeal) => (
              <li key={appeal.id} className="rounded-card border border-rule bg-surface p-3 text-small">
                <p className="font-medium">
                  {appeal.kind === "appeal" ? t("safety.appealKind") : t("safety.complaintKind")} ·{" "}
                  {new Date(appeal.createdAt).toLocaleDateString(i18n.language)} ·{" "}
                  {t(`safety.appealStatus.${appeal.status}`)}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink-muted">{appeal.details}</p>
                {appeal.statementOfReason !== null && (
                  <p className="mt-2 rounded-field bg-panel p-2 text-ink">
                    {t("safety.statementLabel")}: {appeal.statementOfReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        <ComplaintForm
          pending={complaintMutation.isPending}
          error={complaintMutation.isError}
          onSubmit={(details) => complaintMutation.mutate(details)}
        />
      </div>
    </section>
  );
}

/** One report you filed: status + statement, and the appeal flow while it fits. */
function ReportItem({
  report,
  appealPending,
  appealError,
  onAppeal,
}: {
  report: Report;
  appealPending: boolean;
  appealError: boolean;
  onAppeal: (details: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [appealing, setAppealing] = useState(false);
  const [details, setDetails] = useState("");

  // One appeal per report, while the outcome is fresh.
  const appealable =
    (report.status === "resolved" || report.status === "dismissed") &&
    report.appealStatus === "none";

  return (
    <li className="rounded-card border border-rule bg-surface p-3 text-small">
      <p className="font-medium">
        {t(`safety.category.${report.category}`)} ·{" "}
        {new Date(report.createdAt).toLocaleDateString(i18n.language)}
      </p>
      <p className="mt-1 text-ink-muted">
        {t(`safety.status.${report.status}`)}
        {report.resolution !== null && <> · {t(`safety.resolution.${report.resolution}`)}</>}
        {report.appealStatus !== "none" && (
          <> · {t(`safety.appealStatus.${report.appealStatus}`)}</>
        )}
      </p>
      {report.statementOfReason !== null && (
        <p className="mt-2 rounded-field bg-panel p-2 text-ink">
          {t("safety.statementLabel")}: {report.statementOfReason}
        </p>
      )}
      {appealable &&
        (appealing ? (
          <form
            className="mt-3 flex flex-col gap-2 border-t border-rule pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (details.trim() === "") return;
              setAppealing(false);
              onAppeal(details.trim());
            }}
          >
            <label htmlFor={`appeal-${report.id}`} className="text-sm font-medium">
              {t("safety.appealDetailsLabel")}
            </label>
            <textarea
              id={`appeal-${report.id}`}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              rows={2}
              maxLength={2000}
              className="w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay"
            />
            <div>
              <Button type="submit" variant="secondary" disabled={appealPending}>
                {appealPending ? t("safety.appealSending") : t("safety.appealSubmit")}
              </Button>
            </div>
            {appealError && (
              <p role="alert" className="text-small text-oxblood">
                {t("safety.appealError")}
              </p>
            )}
          </form>
        ) : (
          <Button variant="ghost" className="mt-2" onClick={() => setAppealing(true)}>
            {t("safety.appealButton")}
          </Button>
        ))}
    </li>
  );
}

/** The complaint form — the in-app single point of contact (DSA Art. 20). */
function ComplaintForm({
  pending,
  error,
  onSubmit,
}: {
  pending: boolean;
  error: boolean;
  onSubmit: (details: string) => void;
}) {
  const { t } = useTranslation();
  const [details, setDetails] = useState("");

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (details.trim() === "") return;
        setDetails("");
        onSubmit(details.trim());
      }}
    >
      <label htmlFor="complaint-details" className="text-sm font-medium">
        {t("safety.complaintLabel")}
      </label>
      <textarea
        id="complaint-details"
        value={details}
        onChange={(event) => setDetails(event.target.value)}
        rows={2}
        maxLength={2000}
        className="w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay"
      />
      <div>
        <Button type="submit" variant="secondary" disabled={pending || details.trim() === ""}>
          {pending ? t("safety.complaintSending") : t("safety.complaintSubmit")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-small text-oxblood">
          {t("safety.complaintError")}
        </p>
      )}
    </form>
  );
}
