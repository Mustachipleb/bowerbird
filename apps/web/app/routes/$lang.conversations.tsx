import { useParams } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";

import { ConversationList } from "~/components/conversations/ConversationList";

/**
 * The active conversations (M4, spec §4.5): a quiet list — closed endings
 * show inline (an ending is a state, not a deletion), the archive lives on
 * its own route. Guarded like the rest of the signed-in area.
 */
export default function ConversationsPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {() => <ConversationList locale={locale} view="active" />}
    </RequireSession>
  );
}
