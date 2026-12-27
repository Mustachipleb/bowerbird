import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicFooter } from "~/components/PublicFooter";
import { PublicShell } from "~/components/shell/PublicShell";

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
    <PublicShell locale={locale}>
    <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <Link
          to={`/${locale}`}
          className="text-sm font-medium tracking-wide text-emerald-800 uppercase"
        >
          Bowerbird
        </Link>
        <h1 className="text-3xl font-semibold text-balance">{t("guidelines.title")}</h1>
        <p className="text-stone-600">{t("guidelines.intro")}</p>
      </header>

      <section
        aria-labelledby="guidelines-cocreation"
        className="rounded-md border border-stone-200 bg-stone-50 p-4"
      >
        <h2 id="guidelines-cocreation" className="text-lg font-semibold">
          {t("guidelines.coCreationTitle")}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          {t("guidelines.coCreationBody")}
        </p>
      </section>

      <section aria-labelledby="guidelines-principles" className="flex flex-col gap-3">
        <h2 id="guidelines-principles" className="text-xl font-semibold">
          {t("guidelines.principlesTitle")}
        </h2>
        <ul className="flex flex-col gap-3 text-sm text-stone-600">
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
              <span className="font-medium text-stone-900">
                {t(`guidelines.principles.${key}.title`)}
              </span>
              <span>{t(`guidelines.principles.${key}.body`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="guidelines-enforcement" className="flex flex-col gap-2">
        <h2 id="guidelines-enforcement" className="text-xl font-semibold">
          {t("guidelines.enforcementTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("guidelines.enforcementBody")}</p>
        <p className="text-sm text-stone-600">
          <Link to={`/${locale}/safety`} className="text-emerald-900 underline underline-offset-4">
            {t("guidelines.moreSafety")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/transparency`}
            className="text-emerald-900 underline underline-offset-4"
          >
            {t("guidelines.moreTransparency")}
          </Link>
        </p>
      </section>

      <PublicFooter locale={locale} />
    </main>
    </PublicShell>
  );
}
