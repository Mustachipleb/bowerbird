import { useEffect } from "react";
import { Outlet, useParams, type MetaFunction } from "react-router";

import i18n from "~/i18n/config";
import { DEFAULT_LOCALE, isSupportedLocale } from "~/i18n/locales";
import NotFoundPage from "~/components/NotFoundPage";

/**
 * Locale layout: validates the `:lang` URL segment, keeps the i18next
 * instance and <html lang> in sync with it, and renders the locale's pages.
 *
 * In SPA mode only the root route may carry a loader, so locale handling is
 * necessarily client-side; per-locale pre-rendering of the landing pages is a
 * candidate for M6 launch readiness (architecture §3), not a current gap.
 */

/** Localized document title + meta description per locale (audit F3). */
export const meta: MetaFunction = ({ params }) => {
  const lng = isSupportedLocale(params.lang) ? params.lang : DEFAULT_LOCALE;
  return [
    { title: i18n.t("app.title", { lng }) },
    { name: "description", content: i18n.t("app.description", { lng }) },
  ];
};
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
