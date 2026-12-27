import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { api } from "~/lib/api";
import { PublicPage } from "~/components/public/PublicPage";

/**
 * The transparency page (DSA Art. 15 / spec §5, TODO P3-3): the calendar-
 * year aggregates — moderation volume, outcomes, response times and the
 * gender-balance share — plus the single point of contact. PUBLIC by
 * design: the endpoint it renders is aggregate-only; the contract shape
 * has no field that could carry per-member data.
 *
 * Layout (docs/design.md §5): the volume figures stay as quiet stat cards;
 * the action and gender breakdowns are real two-column tables (row label +
 * value, `scope="row"`), horizontally scrollable on narrow screens.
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
    <PublicPage
      locale={locale}
      title={t("transparency.title")}
      lede={t("transparency.intro")}
      ledeDropCap
      // The TOC only lists sections that actually render — the data
      // sections appear once the aggregates load.
      sections={
        metrics === undefined
          ? []
          : [
              { id: "transparency-moderation", label: t("transparency.moderationTitle") },
              { id: "transparency-actions", label: t("transparency.actionsTitle") },
              { id: "transparency-appeals", label: t("transparency.appealsTitle") },
              { id: "transparency-gender", label: t("transparency.genderTitle") },
              { id: "transparency-contact", label: t("transparency.contactTitle") },
            ]
      }
    >
      {metricsQuery.isLoading ? (
        <p className="text-body text-ink-muted">{t("transparency.loading")}</p>
      ) : metricsQuery.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : metrics !== undefined ? (
        <>
          <section aria-labelledby="transparency-moderation" className="flex flex-col gap-3">
            <h2 id="transparency-moderation" className="font-serif text-h2 text-ink">
              {t("transparency.moderationTitle")}
            </h2>
            <p className="caption-serif text-small text-ink-muted">
              {t("transparency.period", {
                start: metrics.periodStart,
                end: metrics.periodEnd,
              })}
            </p>
            {/* The figures as oversized serif numerals (P6-2 publication
                layouts) — the only numbers this page may show, and they
                are aggregates, never per-member. */}
            <dl className="grid grid-cols-2 gap-3 text-small">
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.reportsReceived")}</dt>
                <dd className="numeral-serif mt-1 text-3xl text-clay">{metrics.reportsReceived}</dd>
              </div>
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.reportsResolved")}</dt>
                <dd className="numeral-serif mt-1 text-3xl text-clay">{metrics.reportsResolved}</dd>
              </div>
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.reportsDismissed")}</dt>
                <dd className="numeral-serif mt-1 text-3xl text-clay">{metrics.reportsDismissed}</dd>
              </div>
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.medianResponse")}</dt>
                <dd className="numeral-serif mt-1 text-3xl text-clay">
                  {metrics.medianFirstResponseDays === null
                    ? t("transparency.noData")
                    : metrics.medianFirstResponseDays.toFixed(1)}
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="transparency-actions" className="flex flex-col gap-3">
            <h2 id="transparency-actions" className="font-serif text-h2 text-ink">
              {t("transparency.actionsTitle")}
            </h2>
            {/* tabIndex + role=region: a scrollable table region must be
                keyboard-reachable (WCAG 2.1.1); named after its heading. */}
            <div
              role="region"
              aria-labelledby="transparency-actions"
              tabIndex={0}
              className="overflow-x-auto"
            >
              {/* Broadsheet table (P6-2): heavy rules top/bottom, hairlines
                  between rows and columns; scopes untouched. */}
              <table className="broadsheet w-full min-w-72 text-small">
                <tbody>
                  {(
                    [
                      ["warning", metrics.moderationActions.warning],
                      ["suspension", metrics.moderationActions.suspension],
                      ["ban", metrics.moderationActions.ban],
                      ["pauseInvites", metrics.moderationActions.pauseInvites],
                      ["resumeInvites", metrics.moderationActions.resumeInvites],
                    ] as const
                  ).map(([key, value]) => (
                    <tr key={key}>
                      <th
                        scope="row"
                        className="px-4 py-3 text-left font-normal text-ink-muted"
                      >
                        {t(`safety.resolution.${key}`)}
                      </th>
                      <td className="numeral-serif px-4 py-3 text-right text-ink">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="transparency-appeals" className="flex flex-col gap-3">
            <h2 id="transparency-appeals" className="font-serif text-h2 text-ink">
              {t("transparency.appealsTitle")}
            </h2>
            <dl className="grid grid-cols-2 gap-3 text-small">
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.appealsReceived")}</dt>
                <dd className="mt-1 font-serif text-h3 text-ink">{metrics.appealsReceived}</dd>
              </div>
              <div className="rounded-card border border-rule bg-surface p-4">
                <dt className="text-ink-muted">{t("transparency.appealsUpheld")}</dt>
                <dd className="mt-1 font-serif text-h3 text-ink">{metrics.appealsUpheld}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="transparency-gender" className="flex flex-col gap-3">
            <h2 id="transparency-gender" className="font-serif text-h2 text-ink">
              {t("transparency.genderTitle")}
            </h2>
            <div
              role="region"
              aria-labelledby="transparency-gender"
              tabIndex={0}
              className="overflow-x-auto"
            >
              <table className="broadsheet w-full min-w-72 text-small">
                <tbody>
                  {(
                    [
                      ["women", metrics.genderBalance.women],
                      ["men", metrics.genderBalance.men],
                      ["nonbinary", metrics.genderBalance.nonbinary],
                      ["undisclosed", metrics.genderBalance.undisclosed],
                    ] as const
                  ).map(([key, value]) => (
                    <tr key={key}>
                      <th
                        scope="row"
                        className="px-4 py-3 text-left font-normal text-ink-muted"
                      >
                        {t(`transparency.gender.${key}`)}
                      </th>
                      <td className="numeral-serif px-4 py-3 text-right text-ink">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      {/* Single point of contact (DSA Art. 9 / Art. 20): the in-app complaint
          flow IS the channel — no third party, no ticket queue elsewhere. */}
      <section aria-labelledby="transparency-contact" className="flex flex-col gap-3">
        <h2 id="transparency-contact" className="font-serif text-h2 text-ink">
          {t("transparency.contactTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("transparency.contactBody")}</p>
      </section>
    </PublicPage>
  );
}