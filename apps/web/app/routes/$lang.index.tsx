import { useParams } from "react-router";

import { isSupportedLocale, type Locale } from "~/i18n/locales";
import { LandingPage } from "~/components/LandingPage";
import { PublicShell } from "~/components/shell/PublicShell";

export default function LocaleIndex() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";
  return (
    <PublicShell locale={locale}>
      <LandingPage locale={locale} />
    </PublicShell>
  );
}
