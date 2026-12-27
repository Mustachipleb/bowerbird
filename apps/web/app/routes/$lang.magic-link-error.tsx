import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { isSupportedLocale } from "~/i18n/locales";
import { AuthShell } from "~/components/shell/AuthShell";
import { FoldedNote } from "~/components/ui/motifs";

/**
 * One generic destination for every magic-link failure (expired, used,
 * malformed, address unavailable — the API redirects here for all of them,
 * so this page cannot and does not distinguish failure modes). No state
 * probing, no blame: the letter card offers the two calm next steps.
 *
 * The folded note (HANDOFF §5B, character pass P6-4) keeps the state kind
 * and intentional — a letter that didn't arrive, not an error to blame.
 */
export default function MagicLinkErrorPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <AuthShell locale={locale}>
      <FoldedNote className="h-10 w-10 text-clay" />
      <header className="flex flex-col gap-2">
        <h1 className="font-serif text-h1 text-balance text-ink">{t("magicLinkError.title")}</h1>
        <p className="text-body text-pretty text-ink-muted">{t("magicLinkError.body")}</p>
      </header>

      <nav className="flex flex-col gap-3" aria-label={t("magicLinkError.next")}>
        <Link
          to={`/${locale}/join`}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-field bg-clay px-4 text-body font-medium text-white transition-colors hover:bg-clay-hover"
        >
          {t("magicLinkError.requestNew")}
        </Link>
        <Link
          to={`/${locale}/invite`}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-field border border-clay bg-surface px-4 text-body font-medium text-clay transition-colors hover:bg-clay-soft"
        >
          {t("magicLinkError.redeemInvite")}
        </Link>
        <Link to={`/${locale}`} className="w-fit text-small text-clay underline underline-offset-4 hover:text-clay-hover">
          {t("magicLinkError.backHome")}
        </Link>
      </nav>
    </AuthShell>
  );
}
