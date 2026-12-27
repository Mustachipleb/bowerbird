import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en/common.json";
import fr from "./locales/fr/common.json";
import nl from "./locales/nl/common.json";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./locales";

export const I18N_NAMESPACE = "common";

// No explicit annotation: let the JSON module types flow through so
// i18next's Resource typing sees real catalogues (not `unknown`).
const catalogs = { nl, fr, en };

const resources = Object.fromEntries(
  LOCALES.map((locale) => [locale, { [I18N_NAMESPACE]: catalogs[locale] }]),
);

/**
 * i18next is initialised with bundled catalogues (no backend loader), so
 * translations are available synchronously after init. That keeps it safe for
 * React Router's build-time root render in SPA mode and for Vitest.
 *
 * The catalogues are small (a few hundred keys), so per-locale lazy loading
 * is deliberately not done; revisit if they grow. Server-side emails are
 * translated too (apps/api `email-templates.ts`).
 */
void i18n.use(initReactI18next).init({
  resources,
  lng: DEFAULT_LOCALE,
  fallbackLng: "en",
  defaultNS: I18N_NAMESPACE,
  interpolation: { escapeValue: false }, // React escapes rendered values
});

export type { Locale };
export default i18n;
