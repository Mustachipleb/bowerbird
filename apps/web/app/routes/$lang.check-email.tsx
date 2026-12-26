import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { isSupportedLocale } from "~/i18n/locales";

/**
 * "Check your email" — the quiet landing after a magic-link request or an
 * invite redemption. Deliberately content-free: it never confirms whether
 * an account exists (no enumeration), never shows the address back (no
 * personal data in URLs or logs), and uses no urgency language (spec §2.3).
 */
export default function CheckEmailPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-3 pt-8">
        <p aria-hidden className="text-4xl">
          ✉️
        </p>
        <h1 className="text-3xl font-semibold text-balance">{t("checkEmail.title")}</h1>
        <p className="text-lg leading-relaxed text-pretty">{t("checkEmail.body")}</p>
        <p className="leading-relaxed text-stone-600">{t("checkEmail.spam")}</p>
      </header>

      <p className="text-sm text-stone-500">
        <Link to={`/${locale}`} className="underline underline-offset-4">
          {t("checkEmail.backHome")}
        </Link>
      </p>
    </main>
  );
}
