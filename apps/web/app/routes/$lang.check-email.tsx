import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { isSupportedLocale } from "~/i18n/locales";
import { AuthShell } from "~/components/shell/AuthShell";

/**
 * "Check your email" — the quiet landing after a magic-link request or an
 * invite redemption. Deliberately content-free: it never confirms whether
 * an account exists (no enumeration), never shows the address back (no
 * personal data in URLs or logs), and uses no urgency language (spec §2.3).
 * Rendered as the auth shell's letter card — one clear state, one exit.
 */
export default function CheckEmailPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <AuthShell locale={locale}>
      <header className="flex flex-col gap-3">
        <h1 className="font-serif text-h1 text-balance text-ink">{t("checkEmail.title")}</h1>
        <p className="text-body text-pretty text-ink">{t("checkEmail.body")}</p>
        <p className="text-body text-pretty text-ink-muted">{t("checkEmail.spam")}</p>
      </header>

      <p className="text-small text-ink-muted">
        <Link to={`/${locale}`} className="text-clay underline underline-offset-4 hover:text-clay-hover">
          {t("checkEmail.backHome")}
        </Link>
      </p>
    </AuthShell>
  );
}
