import { Navigate } from "react-router";

import { DEFAULT_LOCALE } from "~/i18n/locales";

/**
 * M0 placeholder for "/". TODO(M1): proper landing page (guidelines, Funding &
 * Promises, language choice). For now, redirect to the default locale.
 */
export default function Home() {
  return <Navigate to={`/${DEFAULT_LOCALE}`} replace />;
}
