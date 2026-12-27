import { useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";

import { ConversationList } from "~/components/conversations/ConversationList";

/**
 * The conversation archive (M4, spec §4.5): conversations that went 30 days
 * dormant are archived here — "cleanup, not punishment". Everything stays
 * retrievable and restorable; no nag notification ever goes out.
 */
export default function ConversationsArchivedPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {() => <ConversationList locale={locale} view="archived" />}
    </RequireSession>
  );
}
