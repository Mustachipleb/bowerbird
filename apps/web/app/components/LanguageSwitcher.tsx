import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import { LOCALES, pathWithLocale, type Locale } from "~/i18n/locales";

/**
 * Locale switcher for the smoke page. Plain links — no client-side state,
 * the URL is the source of truth (and the only thing SSR/pre-render sees).
 */
export function LanguageSwitcher() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const currentLocale = LOCALES.find((locale) => pathname.startsWith(`/${locale}`));

  return (
    <nav aria-label={t("smoke.languageLabel")} className="flex gap-2">
      {LOCALES.map((locale) => {
        const isActive = locale === currentLocale;
        return (
          <Link
            key={locale}
            to={pathWithLocale(pathname, locale as Locale)}
            aria-current={isActive ? "true" : undefined}
            lang={locale}
            className={
              isActive
                ? "rounded-md bg-emerald-800 px-3 py-1.5 text-sm font-medium text-white"
                : "rounded-md border border-emerald-800 px-3 py-1.5 text-sm font-medium text-emerald-900 hover:bg-emerald-50"
            }
          >
            {locale.toUpperCase()}
          </Link>
        );
      })}
    </nav>
  );
}

export default LanguageSwitcher;
