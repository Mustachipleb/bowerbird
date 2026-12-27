import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";

import type { ConversationStatusFilter, Locale } from "@bowerbird/contracts";

import { api } from "~/lib/api";

import { ConversationListItem } from "~/components/conversations/ConversationListItem";
import { MemberShell } from "~/components/shell/MemberShell";

/**
 * The conversation list (M4): a quiet list of the member's conversations —
 * the active view (which also shows closed endings inline; an ending is a
 * state, not a deletion) and the archive view (dormant conversations,
 * gently explained — cleanup, not punishment).
 *
 * Polling: none here — the list refetches on navigation and after any
 * thread mutation. There are no unread counts to keep fresh, by design.
 */
export function ConversationList({
  locale,
  view,
}: {
  locale: Locale;
  view: "active" | "archived";
}) {
  const { t } = useTranslation();

  const status: ConversationStatusFilter | undefined = view === "archived" ? "archived" : undefined;
  const query = useQuery({
    queryKey: ["conversations", status ?? "all"],
    queryFn: () => api.listConversations(status),
  });

  const conversations = query.data?.conversations ?? [];

  return (
    <MemberShell locale={locale}>
    <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">
          {view === "archived" ? t("conversations.archived.title") : t("conversations.title")}
        </h1>
        <p className="text-stone-600">
          {view === "archived" ? t("conversations.archived.intro") : t("conversations.intro")}
        </p>
        {view === "archived" && (
          <Link
            to={`/${locale}/conversations`}
            className="text-sm font-medium text-emerald-900 underline underline-offset-4"
          >
            {t("conversations.archived.backToList")}
          </Link>
        )}
      </header>

      {query.isLoading ? (
        <p className="text-stone-500">{t("conversations.loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("conversations.error")}
        </p>
      ) : conversations.length === 0 ? (
        <p className="text-stone-600">
          {view === "archived" ? t("conversations.emptyArchived") : t("conversations.empty")}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {conversations.map((conversation) => (
            <ConversationListItem
              key={conversation.id}
              conversation={conversation}
              locale={locale}
            />
          ))}
        </div>
      )}

      <footer className="border-t border-stone-200 pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-sm text-emerald-900 underline underline-offset-4"
        >
          {t("conversations.backToAccount")}
        </Link>
      </footer>
    </main>
    </MemberShell>
  );
}
