import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicPage } from "~/components/public/PublicPage";
import { PullQuote } from "~/components/ui/PullQuote";

/**
 * The community guidelines page (spec §6, TODO P4-3) — public, no session
 * required. The principles mirror the product's structural commitments
 * (bilateral opt-in, respect for all genders, consent, privacy, 18+) so the
 * copy describes what the machinery already enforces, not aspirations.
 *
 * Honesty rule honoured here: the co-creation status is stated truthfully —
 * these are the founding team's initial draft, and co-creation with members
 * (per language community, via the member-governed general assembly) is the
 * committed direction, not something that has happened yet. No fabricated
 * member involvement, no legal-compliance claims.
 */
export default function GuidelinesPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";
  const { t } = useTranslation();

  return (
    <PublicPage
      locale={locale}
      title={t("guidelines.title")}
      lede={t("guidelines.intro")}
      ledeDropCap
      sections={[
        { id: "guidelines-cocreation", label: t("guidelines.coCreationTitle") },
        { id: "guidelines-principles", label: t("guidelines.principlesTitle") },
        { id: "guidelines-enforcement", label: t("guidelines.enforcementTitle") },
      ]}
    >
      {/* The honest co-creation status: a printed plate, stated plainly —
          founding-team draft, co-creation still ahead (P6-2). */}
      <section aria-labelledby="guidelines-cocreation" className="plate-panel p-5">
        <h2 id="guidelines-cocreation" className="font-serif text-h3 text-ink">
          {t("guidelines.coCreationTitle")}
        </h2>
        <p className="mt-2 leading-relaxed text-ink-muted">{t("guidelines.coCreationBody")}</p>
      </section>

      <section aria-labelledby="guidelines-principles" className="flex flex-col gap-4">
        <h2 id="guidelines-principles" className="font-serif text-h2 text-ink">
          {t("guidelines.principlesTitle")}
        </h2>
        <PullQuote>{t("guidelines.pullQuote")}</PullQuote>
        <ul className="principles-list flex flex-col gap-4 text-body text-ink-muted">
          {(
            [
              "respect",
              "bilateral",
              "consent",
              "honesty",
              "privacy",
              "adultsOnly",
              "noCommercial",
            ] as const
          ).map((key) => (
            <li key={key} className="flex flex-col gap-1">
              <span className="font-medium text-ink">
                {t(`guidelines.principles.${key}.title`)}
              </span>
              <span className="leading-relaxed">{t(`guidelines.principles.${key}.body`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="guidelines-enforcement" className="flex flex-col gap-3">
        <h2 id="guidelines-enforcement" className="font-serif text-h2 text-ink">
          {t("guidelines.enforcementTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("guidelines.enforcementBody")}</p>
        <p className="text-small text-ink-muted">
          <Link
            to={`/${locale}/safety`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("guidelines.moreSafety")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/transparency`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("guidelines.moreTransparency")}
          </Link>
        </p>
      </section>
    </PublicPage>
  );
}