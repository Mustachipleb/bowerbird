import { Navigate } from "react-router";

import { DEFAULT_LOCALE } from "~/i18n/locales";

/**
 * "/" redirects to the default locale — the landing page itself lives on
 * "/:lang" (M1), where the locale segment drives language negotiation.
 */
export default function Home() {
  return <Navigate to={`/${DEFAULT_LOCALE}`} replace />;
}
