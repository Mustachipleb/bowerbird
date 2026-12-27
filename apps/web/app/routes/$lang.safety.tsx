import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicFooter } from "~/components/PublicFooter";
import { PublicShell } from "~/components/shell/PublicShell";

/**
 * The safety & support page (spec §4.6 / §6, TODO P4-3) — public, no session
 * required. It describes the SAFETY MODEL as built (bilateral opt-in,
 * report/block everywhere, human moderation, transparency) rather than
 * promising features, plus safe-meeting guidance and where to get help.
 *
 * Honesty rules honoured here:
 * - no fabricated external helpline URLs/numbers (only 112, the real
 *   pan-European emergency number, plus "your local emergency services");
 * - the external-resources list is an honest "being built out" note, not a
 *   list of invented links;
 * - no legal-compliance claims.
 */
export default function SafetyPage() {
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
        <h1 className="text-3xl font-semibold text-balance">{t("safetyResources.title")}</h1>
        <p className="text-stone-600">{t("safetyResources.intro")}</p>
      </header>

      <section aria-labelledby="safety-built-in" className="flex flex-col gap-3">
        <h2 id="safety-built-in" className="text-xl font-semibold">
          {t("safetyResources.builtInTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("safetyResources.builtInBody")}</p>
        <ul className="flex flex-col gap-2 text-sm text-stone-600">
          {(
            [
              "bilateralOptIn",
              "reportBlockEverywhere",
              "blockIsBilateral",
              "reportIsPrivate",
              "humanModeration",
            ] as const
          ).map((key) => (
            <li key={key} className="flex gap-2">
              <span aria-hidden="true" className="text-emerald-800">
                ✓
              </span>
              <span>{t(`safetyResources.builtIn.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="safety-meet" className="flex flex-col gap-3">
        <h2 id="safety-meet" className="text-xl font-semibold">
          {t("safetyResources.meetTitle")}
        </h2>
        <ul className="flex flex-col gap-2 text-sm text-stone-600">
          {(["publicPlace", "keepContactPrivate", "trustInstincts"] as const).map((key) => (
            <li key={key} className="flex gap-2">
              <span aria-hidden="true" className="text-emerald-800">
                •
              </span>
              <span>{t(`safetyResources.meet.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="safety-help" className="flex flex-col gap-3">
        <h2 id="safety-help" className="text-xl font-semibold">
          {t("safetyResources.helpTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("safetyResources.helpBody")}</p>
        <p className="leading-relaxed text-stone-600">{t("safetyResources.helpBowerbird")}</p>
      </section>

      <section aria-labelledby="safety-resources" className="flex flex-col gap-2">
        <h2 id="safety-resources" className="text-xl font-semibold">
          {t("safetyResources.resourcesTitle")}
        </h2>
        <p className="leading-relaxed text-stone-600">{t("safetyResources.resourcesBody")}</p>
      </section>

      <section aria-labelledby="safety-more" className="flex flex-col gap-2">
        <h2 id="safety-more" className="sr-only">
          {t("safetyResources.moreTitle")}
        </h2>
        <p className="text-sm text-stone-600">
          <Link
            to={`/${locale}/guidelines`}
            className="text-emerald-900 underline underline-offset-4"
          >
            {t("safetyResources.moreGuidelines")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/transparency`}
            className="text-emerald-900 underline underline-offset-4"
          >
            {t("safetyResources.moreTransparency")}
          </Link>
        </p>
      </section>

      <PublicFooter locale={locale} />
    </main>
    </PublicShell>
  );
}
