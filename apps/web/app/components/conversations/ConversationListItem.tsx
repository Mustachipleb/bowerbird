import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Conversation } from "@bowerbird/contracts";

import { CandidateFacts } from "~/components/introductions/CandidateFacts";

/**
 * One row of the conversation list (M4): the counterpart privacy-floor
 * facts, the lifecycle status and the link into the thread. No last-message
 * preview, no unread state, no counts — the row is a quiet entry, and the
 * thread itself is where conversation lives. The status label is neutral
 * text on a panel chip (docs/design.md §5), never colour-coded.
 */
export function ConversationListItem({
  conversation,
  locale,
}: {
  conversation: Conversation;
  locale: string;
}) {
  const { t, i18n } = useTranslation();

  const statusKey =
    conversation.status === "closed"
      ? "conversations.list.statusClosed"
      : conversation.status === "archived"
        ? "conversations.list.statusArchived"
        : null;

  return (
    <article
      aria-label={t("conversations.list.entry")}
      className="flex flex-col gap-3 rounded-card border border-rule bg-surface p-4"
    >
      <CandidateFacts candidate={conversation.withUser} />
      <div className="flex flex-wrap items-center gap-2 text-small">
        {statusKey !== null && (
          <span className="rounded-full border border-rule bg-panel px-2.5 py-0.5 font-medium text-ink-muted">
            {t(statusKey)}
          </span>
        )}
        {conversation.status === "active" && (
          <span className="text-ink-muted">
            {t("conversations.list.lastActivity", {
              date: new Date(conversation.lastActivityAt).toLocaleDateString(i18n.language),
            })}
          </span>
        )}
        <Link
          to={`/${locale}/conversations/${conversation.id}`}
          className="font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("conversations.list.open")}
        </Link>
      </div>
    </article>
  );
}

export default ConversationListItem;