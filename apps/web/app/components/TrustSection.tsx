import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";

import type { Report } from "@bowerbird/contracts";

import { api } from "~/lib/api";

/**
 * The trust & safety section of the account page (M5, spec §3): the
 * member's OWN reports and their status — nothing else. Reports are
 * internal (DSA Art. 16): the reported member never sees them, there are
 * no public counts, and this list can only ever show the reporter's own
 * rows. Member-affecting decisions carry a statement of reason (DSA
 * Art. 17), shown here when there is one.
 */
export function TrustSection() {
  const { t, i18n } = useTranslation();

  const reportsQuery = useQuery({
    queryKey: ["me/reports"],
    queryFn: () => api.listMyReports(),
  });

  const reports: Report[] = reportsQuery.data?.reports ?? [];

  return (
    <section aria-labelledby="trust-heading" className="flex flex-col gap-3">
      <h2 id="trust-heading" className="text-xl font-semibold">
        {t("safety.title")}
      </h2>
      <p className="text-sm text-stone-600">{t("safety.reportsIntro")}</p>

      {reportsQuery.isLoading ? (
        <p className="text-sm text-stone-500">{t("safety.reportsLoading")}</p>
      ) : reportsQuery.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : reports.length === 0 ? (
        <p className="text-sm text-stone-600">{t("safety.reportsEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((report) => (
            <li key={report.id} className="rounded-md border border-stone-200 p-3 text-sm">
              <p className="font-medium">
                {t(`safety.category.${report.category}`)} ·{" "}
                {new Date(report.createdAt).toLocaleDateString(i18n.language)}
              </p>
              <p className="mt-1 text-stone-600">
                {t(`safety.status.${report.status}`)}
                {report.resolution !== null && (
                  <> · {t(`safety.resolution.${report.resolution}`)}</>
                )}
              </p>
              {report.statementOfReason !== null && (
                <p className="mt-2 rounded-md bg-stone-50 p-2 text-stone-700">
                  {t("safety.statementLabel")}: {report.statementOfReason}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
