import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { DEFAULT_LOCALE } from "~/i18n/locales";
import { Sprig } from "~/components/ui/motifs";

/** Shown for unknown locales / unmatched routes. No metrics, no bait — just a kind exit. */
export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-prose flex-col items-start justify-center gap-4 p-6"
    >
      <Sprig className="h-10 w-10 text-olive" />
      <h1 className="font-serif text-h1 text-balance text-ink">{t("notFound.title")}</h1>
      <p className="text-body text-pretty text-ink-muted">{t("notFound.body")}</p>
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
