import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { isSupportedLocale } from "~/i18n/locales";

/**
 * One generic destination for every magic-link failure (expired, used,
 * malformed, address unavailable — the API redirects here for all of them,
 * so this page cannot and does not distinguish failure modes). No state
 * probing, no blame.
 */
export default function MagicLinkErrorPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-3 pt-8">
        <h1 className="text-3xl font-semibold text-balance">{t("magicLinkError.title")}</h1>
        <p className="text-lg leading-relaxed text-pretty">{t("magicLinkError.body")}</p>
      </header>

      <nav className="flex flex-col gap-3" aria-label={t("magicLinkError.next")}>
        <Link
          to={`/${locale}/join`}
          className="rounded-md bg-emerald-800 px-4 py-3 text-center font-medium text-white hover:bg-emerald-900"
        >
          {t("magicLinkError.requestNew")}
        </Link>
        <Link
          to={`/${locale}/invite`}
          className="rounded-md border border-emerald-800 px-4 py-3 text-center font-medium text-emerald-900 hover:bg-emerald-50"
        >
          {t("magicLinkError.redeemInvite")}
        </Link>
        <Link to={`/${locale}`} className="text-sm text-emerald-900 underline underline-offset-4">
          {t("magicLinkError.backHome")}
        </Link>
      </nav>
    </main>
  );
}
