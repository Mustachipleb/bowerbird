import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { DEFAULT_LOCALE } from "~/i18n/locales";
import { PerchedBird, TwigDivider } from "~/components/ui/motifs";

/**
 * Shown for unknown locales / unmatched routes. No metrics, no bait — just
 * a kind exit. The field-sketch vignette (character pass P6-4, HANDOFF §5B):
 * a bird perched on its branch, a twig divider closing the note — the
 * page is lost, but nobody is lost.
 */
export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-prose flex-col items-start justify-center gap-4 p-6"
    >
      <PerchedBird className="h-12 w-12 text-clay" />
      <h1 className="font-serif text-h1 text-balance text-ink">{t("notFound.title")}</h1>
      <p className="text-body text-pretty text-ink-muted">{t("notFound.body")}</p>
      <TwigDivider className="h-4 w-44 text-ink-muted" />
      <p>
        <Link
          to={`/${DEFAULT_LOCALE}`}
          className="text-body font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("notFound.home")}
        </Link>
      </p>
    </main>
  );
}

export default NotFoundPage;