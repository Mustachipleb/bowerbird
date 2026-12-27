import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicPage } from "~/components/public/PublicPage";
import {
  BowerArc,
  CollectedDots,
  FoldedNote,
  Key,
  PressedLeaf,
  SealedLetter,
  Sprig,
} from "~/components/ui/motifs";

/**
 * The illustrated "How introductions work" page (character pass P6-3,
 * HANDOFF §5C): public, plain-language, illustrated explanation of the
 * matching machinery as built — declared-only matching, one yes per day,
 * silent non-matches — plus the public promises as quiet illustrated cards.
 *
 * Honesty rules honoured here (spec §2/§4.2): no scores, no percentages, no
 * completeness signals anywhere on the page; the illustrations are decorative
 * (aria-hidden motifs), and the promises are the §7 anti-patterns stated as
 * cards — no metrics, no urgency, no dark patterns. Existing route paths do
 * not change; this is a new discoverable surface linked from the header and
 * the public footer.
 */

const STEPS = [
  { id: "step", motif: FoldedNote, titleKey: "step1Title", bodyKey: "step1Body" },
  { id: "step", motif: BowerArc, titleKey: "step2Title", bodyKey: "step2Body" },
  { id: "step", motif: Key, titleKey: "step3Title", bodyKey: "step3Body" },
  { id: "step", motif: SealedLetter, titleKey: "step4Title", bodyKey: "step4Body" },
] as const;

const PROMISES = [
  { motif: CollectedDots, titleKey: "noSwipeTitle", bodyKey: "noSwipeBody" },
  { motif: PressedLeaf, titleKey: "noScoresTitle", bodyKey: "noScoresBody" },
  { motif: Sprig, titleKey: "noUrgencyTitle", bodyKey: "noUrgencyBody" },
  { motif: BowerArc, titleKey: "noAdsTitle", bodyKey: "noAdsBody" },
] as const;

export default function HowItWorksPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";
  const { t } = useTranslation();

  return (
    <PublicPage
      locale={locale}
      title={t("howItWorks.title")}
      lede={t("howItWorks.intro")}
      ledeDropCap
      sections={[
        { id: "how-steps", label: t("howItWorks.stepsTitle") },
        { id: "how-promises", label: t("howItWorks.promisesTitle") },
      ]}
    >
      <section aria-labelledby="how-steps" className="flex flex-col gap-6">
        <h2 id="how-steps" className="font-serif text-h2 text-ink">
          {t("howItWorks.stepsTitle")}
        </h2>
        {/* The machine as four quiet field-notebook pages: a motif, a
            heading, plain language. No scores, no percentages. */}
        <ol className="principles-list flex list-none flex-col gap-6 pl-0">
          {STEPS.map((step, index) => {
            const Motif = step.motif;
            return (
              <li key={step.titleKey} className="flex items-start gap-4">
                <Motif className="mt-1 h-8 w-8 shrink-0 text-clay" />
                <div className="flex flex-col gap-1">
                  <h3 className="font-serif text-h3 text-ink">
                    <span aria-hidden="true" className="numeral-serif mr-2 text-clay">
                      {index + 1}
                    </span>
                    {t(`howItWorks.${step.titleKey}`)}
                  </h3>
                  <p className="leading-relaxed text-ink-muted">{t(`howItWorks.${step.bodyKey}`)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="how-promises" className="flex flex-col gap-4">
        <h2 id="how-promises" className="font-serif text-h2 text-ink">
          {t("howItWorks.promisesTitle")}
        </h2>
        {/* The public promises visual summary (HANDOFF §5C): the §7
            anti-patterns as quiet illustrated cards — no metrics, no
            urgency, no dark patterns. */}
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PROMISES.map((promise) => {
            const Motif = promise.motif;
            return (
              <li
                key={promise.titleKey}
                className="flex flex-col gap-2 rounded-card border border-rule bg-surface p-5"
              >
                <Motif className="h-6 w-6 text-olive" />
                <h3 className="font-serif text-h3 text-ink">{t(`howItWorks.promises.${promise.titleKey}`)}</h3>
                <p className="text-small leading-relaxed text-ink-muted">
                  {t(`howItWorks.promises.${promise.bodyKey}`)}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="text-small text-ink-muted">
          <Link
            to={`/${locale}/funding`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("footer.funding")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/transparency`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("footer.transparency")}
          </Link>
        </p>
      </section>
    </PublicPage>
  );
}