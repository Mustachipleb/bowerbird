import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { DEFAULT_LOCALE } from "~/i18n/locales";

/** Shown for unknown locales / unmatched routes. No metrics, no bait — just a kind exit. */
export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">{t("notFound.title")}</h1>
      <p className="text-lg leading-relaxed">{t("notFound.body")}</p>
      <p>
        <Link to={`/${DEFAULT_LOCALE}`} className="text-emerald-800 underline underline-offset-4">
          {t("notFound.home")}
        </Link>
      </p>
    </main>
  );
}

export default NotFoundPage;
