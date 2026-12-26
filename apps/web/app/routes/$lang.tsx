import { useEffect } from "react";
import { Outlet, useParams } from "react-router";

import i18n from "~/i18n/config";
import { isSupportedLocale } from "~/i18n/locales";
import NotFoundPage from "~/components/NotFoundPage";

/**
 * Locale layout: validates the `:lang` URL segment, keeps the i18next
 * instance and <html lang> in sync with it, and renders the locale's pages.
 *
 * In SPA mode only the root route may carry a loader, so locale handling is
 * necessarily client-side. TODO(M1): per-locale pre-rendering for landing pages.
 */
export default function LocaleLayout() {
  const { lang } = useParams();
  const isValid = isSupportedLocale(lang);

  useEffect(() => {
    if (!isValid || lang === undefined) return;
    if (i18n.language !== lang) void i18n.changeLanguage(lang);
    document.documentElement.lang = lang;
  }, [lang, isValid]);

  if (!isValid) return <NotFoundPage />;

  return <Outlet />;
}
