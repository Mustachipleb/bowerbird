import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { PublicPage } from "~/components/public/PublicPage";
import { CheckMark } from "~/components/ui/CheckMark";
import { Eyebrow } from "~/components/ui/Eyebrow";
import { PullQuote } from "~/components/ui/PullQuote";
import { PressedLeaf } from "~/components/ui/motifs";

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
    <PublicPage
      locale={locale}
      title={t("safetyResources.title")}
      lede={t("safetyResources.intro")}
      ledeDropCap
      sections={[
        { id: "safety-built-in", label: t("safetyResources.builtInTitle") },
        { id: "safety-meet", label: t("safetyResources.meetTitle") },
        { id: "safety-help", label: t("safetyResources.helpTitle") },
        { id: "safety-resources", label: t("safetyResources.resourcesTitle") },
      ]}
    >
      <section aria-labelledby="safety-built-in" className="flex flex-col gap-3">
        <h2 id="safety-built-in" className="font-serif text-h2 text-ink">
          {t("safetyResources.builtInTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("safetyResources.builtInBody")}</p>
        {/* The safety model as built — the machinery on a printed plate
            (plate treatment P6-2), checked off rather than promised. */}
        <div className="plate-panel flex flex-col gap-3 p-5">
          <Eyebrow motif={<PressedLeaf className="h-4 w-4 text-olive" />}>
            {t("safetyResources.builtIn.eyebrow")}
          </Eyebrow>
          <ul className="flex flex-col gap-2 text-body text-ink">
            {(
              [
                "bilateralOptIn",
                "reportBlockEverywhere",
                "blockIsBilateral",
                "reportIsPrivate",
                "humanModeration",
              ] as const
            ).map((key) => (
              <li key={key} className="flex items-start gap-2">
                <CheckMark className="mt-1 h-4 w-4 shrink-0 text-olive" />
                <span>{t(`safetyResources.builtIn.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <PullQuote>{t("safetyResources.pullQuote")}</PullQuote>
      </section>

      <section aria-labelledby="safety-meet" className="flex flex-col gap-3">
        <h2 id="safety-meet" className="font-serif text-h2 text-ink">
          {t("safetyResources.meetTitle")}
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-body text-ink marker:text-ink-muted">
          {(["publicPlace", "keepContactPrivate", "trustInstincts"] as const).map((key) => (
            <li key={key}>{t(`safetyResources.meet.${key}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="safety-help" className="flex flex-col gap-3">
        <h2 id="safety-help" className="font-serif text-h2 text-ink">
          {t("safetyResources.helpTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("safetyResources.helpBody")}</p>
        <p className="leading-relaxed text-ink-muted">{t("safetyResources.helpBowerbird")}</p>
      </section>

      <section aria-labelledby="safety-resources" className="flex flex-col gap-2">
        <h2 id="safety-resources" className="font-serif text-h2 text-ink">
          {t("safetyResources.resourcesTitle")}
        </h2>
        <p className="leading-relaxed text-ink-muted">{t("safetyResources.resourcesBody")}</p>
      </section>

      <section aria-labelledby="safety-more" className="flex flex-col gap-2">
        <h2 id="safety-more" className="sr-only">
          {t("safetyResources.moreTitle")}
        </h2>
        <p className="text-small text-ink-muted">
          <Link
            to={`/${locale}/guidelines`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("safetyResources.moreGuidelines")}
          </Link>
          {" · "}
          <Link
            to={`/${locale}/transparency`}
            className="text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("safetyResources.moreTransparency")}
          </Link>
        </p>
      </section>
    </PublicPage>
  );
}