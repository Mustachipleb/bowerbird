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
    <nav aria-label={t("language.label")} className="flex gap-2">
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
                ? // Selected locale: olive-soft + olive border — and the
                  // label itself (NL/FR/EN) plus aria-current, never
                  // colour alone (design.md §3.1).
                  "rounded-field border border-olive bg-olive-soft px-3 py-1.5 text-small font-medium text-ink"
                : "rounded-field border border-rule bg-surface px-3 py-1.5 text-small font-medium text-ink hover:border-olive"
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
