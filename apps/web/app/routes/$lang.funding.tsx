import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicPage } from "~/components/public/PublicPage";
import { CheckMark } from "~/components/ui/CheckMark";
import { Eyebrow } from "~/components/ui/Eyebrow";
import { Footnote } from "~/components/ui/Footnote";
import { PullQuote } from "~/components/ui/PullQuote";
import { BowerArc } from "~/components/ui/motifs";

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
    <PublicPage
      locale={locale}
      title={t("funding.title")}
      lede={t("funding.intro")}
      ledeDropCap
      sections={[
        { id: "funding-structure", label: t("funding.structureTitle") },
        { id: "funding-current", label: t("funding.currentTitle") },
        { id: "funding-financials", label: t("funding.financialsTitle") },
        { id: "funding-dues", label: t("funding.duesTitle") },
        { id: "funding-guarantees", label: t("funding.guaranteesTitle") },
        { id: "funding-donations", label: t("funding.donationsTitle") },
      ]}
    >
      <section aria-labelledby="funding-structure" className="flex flex-col gap-2">
        <h2 id="funding-structure" className="font-serif text-h2 text-ink">
          {t("funding.structureTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("funding.structureBody")}</p>
      </section>

      <section aria-labelledby="funding-current" className="flex flex-col gap-3">
        <h2 id="funding-current" className="font-serif text-h2 text-ink">
          {t("funding.currentTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("funding.currentBody")}</p>
        {/* The §7 anti-patterns as promises — an olive checklist on a
            printed plate, not a list of crossed-out red flags
            (docs/design.md §5; plate treatment P6-2). */}
        <div className="plate-panel flex flex-col gap-3 p-5">
          <Eyebrow motif={<BowerArc className="h-4 w-6 text-clay" />}>
            {t("funding.not.eyebrow")}
          </Eyebrow>
          <ul className="flex flex-col gap-2 text-body text-ink">
            {(
              ["noAds", "noDataSales", "noPayToWin", "noPremiumTier", "noPurchasableInvites"] as const
            ).map((key) => (
              <li key={key} className="flex items-start gap-2">
                <CheckMark className="mt-1 h-4 w-4 shrink-0 text-olive" />
                <span>{t(`funding.not.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <PullQuote>{t("funding.pullQuote")}</PullQuote>
      </section>

      <section aria-labelledby="funding-financials" className="flex flex-col gap-3">
        <h2 id="funding-financials" className="font-serif text-h2 text-ink">
          {t("funding.financialsTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("funding.financialsBody")}</p>
        {/* Honest placeholders — each metric is "to be published", never a
            fabricated figure (spec §8.1). */}
        <dl className="grid grid-cols-1 gap-3 text-small sm:grid-cols-3">
          {(
            [
              ["costs", t("funding.financials.costs")],
              ["donations", t("funding.financials.donations")],
              ["runway", t("funding.financials.runway")],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-card border border-rule bg-surface p-4">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="mt-1 font-medium text-ink">{t("funding.financials.pending")}</dd>
            </div>
          ))}
        </dl>
        <Footnote>{t("funding.financials.note")}</Footnote>
      </section>

      <section aria-labelledby="funding-dues" className="flex flex-col gap-3">
        <h2 id="funding-dues" className="font-serif text-h2 text-ink">
          {t("funding.duesTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("funding.duesIntro")}</p>
        <ol className="steps-serif flex list-decimal flex-col gap-3 pl-6 text-body text-ink marker:text-ink-muted">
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
        <h2 id="funding-guarantees" className="font-serif text-h2 text-ink">
          {t("funding.guaranteesTitle")}
        </h2>
        <ul className="flex flex-col gap-2 text-body text-ink">
          {(["noGating", "noDuesBeforeVote", "donationsOptional"] as const).map((key) => (
            <li key={key} className="flex items-start gap-2">
              <CheckMark className="mt-1 h-4 w-4 shrink-0 text-olive" />
              <span>{t(`funding.guarantees.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="funding-donations" className="flex flex-col gap-2">
        <h2 id="funding-donations" className="font-serif text-h2 text-ink">
          {t("funding.donationsTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("funding.donationsBody")}</p>
      </section>

      <section aria-labelledby="funding-more" className="flex flex-col gap-2">
        <h2 id="funding-more" className="sr-only">
          {t("funding.moreTitle")}
        </h2>
        <p className="text-small text-ink-muted">
          <Link
            to={`/${locale}/transparency`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("funding.moreTransparency")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/guidelines`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("funding.moreGuidelines")}
          </Link>
        </p>
      </section>
    </PublicPage>
  );
}