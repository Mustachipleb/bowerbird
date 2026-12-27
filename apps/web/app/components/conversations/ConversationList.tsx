import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";

import type { ConversationStatusFilter, Locale } from "@bowerbird/contracts";

import { api } from "~/lib/api";

import { ConversationListItem } from "~/components/conversations/ConversationListItem";
import { MemberShell } from "~/components/shell/MemberShell";
import { EmptyState } from "~/components/ui/EmptyState";
import { FoldedNote } from "~/components/ui/motifs";
import { PageHeader } from "~/components/ui/PageHeader";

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
      <PageHeader
        title={view === "archived" ? t("conversations.archived.title") : t("conversations.title")}
        lede={view === "archived" ? t("conversations.archived.intro") : t("conversations.intro")}
        className="pt-4"
      />

      {view === "archived" && (
        <Link
          to={`/${locale}/conversations`}
          className="w-fit text-small font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("conversations.archived.backToList")}
        </Link>
      )}

      {query.isLoading ? (
        <p className="text-body text-ink-muted">{t("conversations.loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("conversations.error")}
        </p>
      ) : conversations.length === 0 ? (
        <EmptyState
          title={view === "archived" ? t("conversations.emptyArchived") : t("conversations.empty")}
          motif={<FoldedNote className="h-8 w-8 text-ink-muted" />}
        />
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

      <footer className="border-t border-rule pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("conversations.backToAccount")}
        </Link>
      </footer>
    </main>
    </MemberShell>
  );
}