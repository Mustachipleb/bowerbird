import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { api } from "~/lib/api";
import { PublicShell } from "~/components/shell/PublicShell";

/**
 * The transparency page (DSA Art. 15 / spec §5, TODO P3-3): the calendar-
 * year aggregates — moderation volume, outcomes, response times and the
 * gender-balance share — plus the single point of contact. PUBLIC by
 * design: the endpoint it renders is aggregate-only; the contract shape
 * has no field that could carry per-member data.
 */
export default function TransparencyPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";
  const { t } = useTranslation();

  const metricsQuery = useQuery({
    queryKey: ["transparency"],
    queryFn: () => api.getTransparency(),
  });
  const metrics = metricsQuery.data;

  return (
    <PublicShell locale={locale}>
    <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("transparency.title")}</h1>
        <p className="text-stone-600">{t("transparency.intro")}</p>
      </header>

      {metricsQuery.isLoading ? (
        <p className="text-sm text-stone-500">{t("transparency.loading")}</p>
      ) : metricsQuery.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : metrics !== undefined ? (
        <>
          <section aria-labelledby="transparency-moderation" className="flex flex-col gap-3">
            <h2 id="transparency-moderation" className="text-xl font-semibold">
              {t("transparency.moderationTitle")}
            </h2>
            <p className="text-sm text-stone-600">
              {t("transparency.period", {
                start: metrics.periodStart,
                end: metrics.periodEnd,
              })}
            </p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.reportsReceived")}</dt>
                <dd className="text-lg font-semibold">{metrics.reportsReceived}</dd>
              </div>
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.reportsResolved")}</dt>
                <dd className="text-lg font-semibold">{metrics.reportsResolved}</dd>
              </div>
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.reportsDismissed")}</dt>
                <dd className="text-lg font-semibold">{metrics.reportsDismissed}</dd>
              </div>
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.medianResponse")}</dt>
                <dd className="text-lg font-semibold">
                  {metrics.medianFirstResponseDays === null
                    ? t("transparency.noData")
                    : metrics.medianFirstResponseDays.toFixed(1)}
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="transparency-actions" className="flex flex-col gap-3">
            <h2 id="transparency-actions" className="text-xl font-semibold">
              {t("transparency.actionsTitle")}
            </h2>
            <ul className="flex flex-col gap-2 text-sm">
              {(
                [
                  ["warning", metrics.moderationActions.warning],
                  ["suspension", metrics.moderationActions.suspension],
                  ["ban", metrics.moderationActions.ban],
                  ["pauseInvites", metrics.moderationActions.pauseInvites],
                  ["resumeInvites", metrics.moderationActions.resumeInvites],
                ] as const
              ).map(([key, value]) => (
                <li
                  key={key}
                  className="flex justify-between rounded-md border border-stone-200 p-3"
                >
                  <span className="text-stone-600">{t(`safety.resolution.${key}`)}</span>
                  <span className="font-semibold">{value}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="transparency-appeals" className="flex flex-col gap-3">
            <h2 id="transparency-appeals" className="text-xl font-semibold">
              {t("transparency.appealsTitle")}
            </h2>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.appealsReceived")}</dt>
                <dd className="text-lg font-semibold">{metrics.appealsReceived}</dd>
              </div>
              <div className="rounded-md border border-stone-200 p-3">
                <dt className="text-stone-600">{t("transparency.appealsUpheld")}</dt>
                <dd className="text-lg font-semibold">{metrics.appealsUpheld}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="transparency-gender" className="flex flex-col gap-3">
            <h2 id="transparency-gender" className="text-xl font-semibold">
              {t("transparency.genderTitle")}
            </h2>
            <ul className="flex flex-col gap-2 text-sm">
              {(
                [
                  ["women", metrics.genderBalance.women],
                  ["men", metrics.genderBalance.men],
                  ["nonbinary", metrics.genderBalance.nonbinary],
                  ["undisclosed", metrics.genderBalance.undisclosed],
                ] as const
              ).map(([key, value]) => (
                <li
                  key={key}
                  className="flex justify-between rounded-md border border-stone-200 p-3"
                >
                  <span className="text-stone-600">{t(`transparency.gender.${key}`)}</span>
                  <span className="font-semibold">{value}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}

      {/* Single point of contact (DSA Art. 9 / Art. 20): the in-app complaint
          flow IS the channel — no third party, no ticket queue elsewhere. */}
      <section aria-labelledby="transparency-contact" className="flex flex-col gap-3">
        <h2 id="transparency-contact" className="text-xl font-semibold">
          {t("transparency.contactTitle")}
        </h2>
        <p className="text-sm text-stone-600">{t("transparency.contactBody")}</p>
      </section>

      <footer className="border-t border-stone-200 pt-6">
        <Link to={`/${locale}`} className="text-sm text-emerald-900 underline underline-offset-4">
          {t("transparency.backHome")}
        </Link>
      </footer>
    </main>
    </PublicShell>
  );
}
