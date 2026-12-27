import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicFooter } from "~/components/PublicFooter";
import { PublicShell } from "~/components/shell/PublicShell";

/**
 * The Funding & Promises page (spec §8 / §8.1 / §8.2, TODO P4-3) — public,
 * live from day one, no session required. It states, honestly and in writing:
 *
 * - how Bowerbird is structured and funded (vzw/ASBL non-profit; founding
 *   team + donations; the §7 anti-patterns are promises, not aspirations);
 * - the commitment to publish financials monthly (§8.1 step 1) — with the
 *   actual figures as an honest placeholder until the operator publishes them
 *   (no fabricated costs/runway);
 * - the §8.1 dues process, committed in advance, and the guarantees that
 *   dues/donations never touch matching or gate a feature;
 * - that this build has NO payment integration: the policy and page are live,
 *   the payment rails (and their consumer-law review) are a deliberate later
 *   step ([HUMAN]).
 *
 * No dark patterns, no fake metrics, no legal-compliance claims.
 */
export default function FundingPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";
  const { t } = useTranslation();

  return (
    <PublicShell locale={locale}>
      <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <Link
          to={`/${locale}`}
          className="text-sm font-medium tracking-wide text-emerald-800 uppercase"
        >
          Bowerbird
        </Link>
        <h1 className="text-3xl font-semibold text-balance">{t("funding.title")}</h1>
        <p className="text-stone-600">{t("funding.intro")}</p>
      </header>

      <section aria-labelledby="funding-structure" className="flex flex-col gap-2">
        <h2 id="funding-structure" className="text-xl font-semibold">
          {t("funding.structureTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("funding.structureBody")}</p>
      </section>

      <section aria-labelledby="funding-current" className="flex flex-col gap-3">
        <h2 id="funding-current" className="text-xl font-semibold">
          {t("funding.currentTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("funding.currentBody")}</p>
        <ul className="flex flex-col gap-2 text-sm text-stone-600">
          {(
            ["noAds", "noDataSales", "noPayToWin", "noPremiumTier", "noPurchasableInvites"] as const
          ).map((key) => (
            <li key={key} className="flex gap-2">
              <span aria-hidden="true" className="text-emerald-800">
                ✕
              </span>
              <span>{t(`funding.not.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="funding-financials" className="flex flex-col gap-3">
        <h2 id="funding-financials" className="text-xl font-semibold">
          {t("funding.financialsTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("funding.financialsBody")}</p>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          {(
            [
              ["costs", t("funding.financials.costs")],
              ["donations", t("funding.financials.donations")],
              ["runway", t("funding.financials.runway")],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-md border border-stone-200 p-3">
              <dt className="text-stone-600">{label}</dt>
              <dd className="mt-1 font-semibold text-stone-500">
                {t("funding.financials.pending")}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-stone-500">{t("funding.financials.note")}</p>
      </section>

      <section aria-labelledby="funding-dues" className="flex flex-col gap-3">
        <h2 id="funding-dues" className="text-xl font-semibold">
          {t("funding.duesTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("funding.duesIntro")}</p>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-stone-600">
          {(
            [
              "publicFinancials",
              "proposalWithReview",
              "consultation",
              "memberVote",
              "noticePeriod",
            ] as const
          ).map((key) => (
            <li key={key}>{t(`funding.duesSteps.${key}`)}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="funding-guarantees" className="flex flex-col gap-3">
        <h2 id="funding-guarantees" className="text-xl font-semibold">
          {t("funding.guaranteesTitle")}
        </h2>
        <ul className="flex flex-col gap-2 text-sm text-stone-600">
          {(["noGating", "noDuesBeforeVote", "donationsOptional"] as const).map((key) => (
            <li key={key} className="flex gap-2">
              <span aria-hidden="true" className="text-emerald-800">
                ✓
              </span>
              <span>{t(`funding.guarantees.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="funding-donations" className="flex flex-col gap-2">
        <h2 id="funding-donations" className="text-xl font-semibold">
          {t("funding.donationsTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("funding.donationsBody")}</p>
      </section>

      <section aria-labelledby="funding-more" className="flex flex-col gap-2">
        <h2 id="funding-more" className="sr-only">
          {t("funding.moreTitle")}
        </h2>
        <p className="text-sm text-stone-600">
          <Link
            to={`/${locale}/transparency`}
            className="text-emerald-900 underline underline-offset-4"
          >
            {t("funding.moreTransparency")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/guidelines`}
            className="text-emerald-900 underline underline-offset-4"
          >
            {t("funding.moreGuidelines")}
          </Link>
        </p>
      </section>

      <PublicFooter locale={locale} />
      </main>
    </PublicShell>
  );
}
