import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Locale, Message, SessionResponse } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { Dialog } from "~/components/ui/Dialog";
import { FoldedNote } from "~/components/ui/motifs";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { SafetyMenu } from "~/components/SafetyMenu";
import { CandidateFacts } from "~/components/introductions/CandidateFacts";
import { ConversationPrompt } from "~/components/conversations/ConversationPrompt";
import { MemberShell } from "~/components/shell/MemberShell";

/** One day's worth of messages, with its localized dateline. */
interface DayGroup {
  /** `Date.toDateString()` — a locale-independent group key. */
  key: string;
  label: string;
  messages: Message[];
}

/** Group a chronological message list into per-day groups, in order. */
function groupByDay(messages: Message[], language: string): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const message of messages) {
    const date = new Date(message.createdAt);
    const key = date.toDateString();
    const last = groups.at(-1);
    if (last !== undefined && last.key === key) {
      last.messages.push(message);
    } else {
      groups.push({
        key,
        label: date.toLocaleDateString(language, {
          weekday: "long",
          day: "numeric",
          month: "long",
        }),
        messages: [message],
      });
    }
  }
  return groups;
}

/**
 * One conversation thread (M4, spec §4.5): the shared-prompt opener, the
 * message list and the composer, plus the two lifecycle actions — the
 * graceful close (neutral for both; the confirmation is a focus-trapped
 * Dialog, docs/design.md §5) and restoring from the archive.
 *
 * Layout (docs/design.md §5): desktop is two columns — the match context
 * card (privacy-floor facts + opener) sticks on the left while the
 * messages + composer live on the right; mobile is a single column with a
 * composer that sticks above the bottom nav. Bubbles are tinted, never
 * saturated (own: clay-soft, match: surface); timestamps are quiet.
 *
 * The thread as correspondence (character pass P6-5, HANDOFF §5B): the
 * message list is grouped into per-day sections — each with a quiet rule
 * and its localized date set in italic serif (the letter's dateline) —
 * the opening message reads like the first line of a letter (italic
 * serif), and the composer is a note.
 *
 * Polling only (10 s while active — no websockets, and no read receipts,
 * online status or typing indicators exist anywhere in the protocol). The
 * thread is the conversation: no previews, no counts, no re-engagement
 * prompts — when it is quiet, it is quiet.
 */
export default function ConversationPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {(session) => (
        <MemberShell locale={locale}>
        <ConversationThread locale={locale} session={session} />
        </MemberShell>
      )}
    </RequireSession>
  );
}

function ConversationThread({ locale, session }: { locale: Locale; session: SessionResponse }) {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const conversationId = id ?? "";
  const queryClient = useQueryClient();

  const conversationQuery = useQuery({
    queryKey: ["conversations", conversationId],
    queryFn: () => api.getConversation(conversationId),
  });
  const conversation = conversationQuery.data;
  const active = conversation?.status === "active";

  // Polling: the only "realtime" this product has (decision: polling/SSE
  // first — and for conversations, plain polling is enough).
  const messagesQuery = useQuery({
    queryKey: ["conversations", conversationId, "messages"],
    queryFn: () => api.getMessages(conversationId),
    refetchInterval: active ? 10_000 : false,
  });

  const invalidateThread = () => {
    void queryClient.invalidateQueries({ queryKey: ["conversations", conversationId] });
    void queryClient.invalidateQueries({ queryKey: ["conversations"] });
  };

  const sendMutation = useMutation({
    mutationFn: (body: string) => api.sendMessage(conversationId, body),
    onSuccess: invalidateThread,
  });

  const closeMutation = useMutation({
    mutationFn: () => api.closeConversation(conversationId),
    onSuccess: invalidateThread,
  });

  const restoreMutation = useMutation({
    mutationFn: () => api.restoreConversation(conversationId),
    onSuccess: invalidateThread,
  });

  const [draft, setDraft] = useState("");
  const [confirmingClose, setConfirmingClose] = useState(false);

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      <PageHeader
        title={t("conversations.thread.title")}
        back={{ label: t("conversations.thread.backToList"), to: `/${locale}/conversations` }}
        className="pt-4"
      />

      {conversationQuery.isLoading ? (
        <p className="text-body text-ink-muted">{t("conversations.loading")}</p>
      ) : conversationQuery.isError ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-small text-oxblood">
            {t("conversations.thread.notFound")}
          </p>
          <Link
            to={`/${locale}/conversations`}
            className="text-small font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("conversations.thread.backToList")}
          </Link>
        </div>
      ) : conversation !== undefined ? (
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
          {/* Match context — sticky on desktop, first on mobile. */}
          <aside className="w-full shrink-0 lg:w-72">
            <section
              aria-label={t("conversations.thread.withAria")}
              className="flex flex-col gap-3 rounded-card border border-rule bg-surface p-4 lg:sticky lg:top-8"
            >
              <CandidateFacts candidate={conversation.withUser} />
              <ConversationPrompt prompt={conversation.prompt} />
            </section>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {conversation.status === "closed" && (
              <Notice role="status" variant="info">
                {t("conversations.thread.closedBanner")}
              </Notice>
            )}
            {conversation.status === "archived" && (
              <div className="flex flex-col gap-3 rounded-card border border-rule bg-panel p-4">
                <p role="status" className="text-small text-ink">
                  {t("conversations.thread.archivedBanner")}
                </p>
                <div>
                  <Button
                    variant="secondary"
                    disabled={restoreMutation.isPending}
                    onClick={() => restoreMutation.mutate()}
                  >
                    {restoreMutation.isPending
                      ? t("conversations.archived.restoring")
                      : t("conversations.archived.restore")}
                  </Button>
                </div>
                {restoreMutation.isError && (
                  <p role="alert" className="text-small text-oxblood">
                    {t("conversations.archived.error")}
                  </p>
                )}
              </div>
            )}

            <section aria-labelledby="messages-heading" className="flex flex-col gap-3">
              <h2 id="messages-heading" className="font-serif text-h2 text-ink">
                {t("conversations.thread.messagesTitle")}
              </h2>
              {messagesQuery.isLoading ? (
                <p className="text-body text-ink-muted">{t("conversations.loading")}</p>
              ) : messagesQuery.isError ? (
                <p role="alert" className="text-small text-oxblood">
                  {t("conversations.error")}
                </p>
              ) : (messagesQuery.data?.messages.length ?? 0) === 0 ? (
                <p className="text-body text-ink-muted">{t("conversations.thread.messagesEmpty")}</p>
              ) : (
                <div className="flex flex-col gap-5">
                  {groupByDay(messagesQuery.data?.messages ?? [], i18n.language).map(
                    (group, groupIndex) => (
                      <section
                        key={group.key}
                        aria-label={group.label}
                        className="flex flex-col gap-2"
                      >
                        {/* The dateline (P6-5): a quiet rule with the
                            localized date in italic serif — the letter's
                            own heading for the day. */}
                        <p className="flex items-center gap-3 pb-1">
                          <span aria-hidden="true" className="h-px flex-1 bg-rule" />
                          <span className="caption-serif text-small text-ink-muted">
                            {group.label}
                          </span>
                          <span aria-hidden="true" className="h-px flex-1 bg-rule" />
                        </p>
                        <ul className="flex flex-col gap-2">
                          {group.messages.map((message, messageIndex) => {
                            const mine = message.senderId === session.id;
                            // The thread's opening line reads like the
                            // first line of a letter (P6-5).
                            const isFirst = groupIndex === 0 && messageIndex === 0;
                            return (
                              <li
                                key={message.id}
                                className={
                                  mine
                                    ? "max-w-[85%] self-end rounded-card rounded-br-sm border border-clay/20 bg-clay-soft p-3 text-small text-ink"
                                    : "max-w-[85%] self-start rounded-card rounded-bl-sm border border-rule bg-surface p-3 text-small text-ink"
                                }
                              >
                                <p className="text-xs text-ink-muted">
                                  {mine
                                    ? t("conversations.thread.you")
                                    : t("conversations.thread.them")}{" "}
                                  ·{" "}
                                  {new Date(message.createdAt).toLocaleTimeString(i18n.language, {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </p>
                                <p
                                  className={`mt-1 whitespace-pre-wrap text-pretty ${
                                    isFirst ? "font-serif italic" : ""
                                  }`.trim()}
                                >
                                  {message.body}
                                </p>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ),
                  )}
                </div>
              )}
            </section>

            {active ? (
              <form
                /* Sticky above the mobile bottom nav (design.md §5); static
                   in the right column on desktop. */
                className="sticky bottom-16 z-30 -mx-6 bg-paper/95 px-6 py-3 lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:py-0"
                onSubmit={(event) => {
                  event.preventDefault();
                  const body = draft.trim();
                  if (body === "") return;
                  sendMutation.mutate(body);
                  setDraft("");
                }}
              >
                {/* The composer as a note (P6-5): a paper panel with the
                    folded-note motif beside its label. */}
                <div className="flex flex-col gap-3 rounded-card border border-rule bg-surface p-4">
                  <label
                    htmlFor="message-body"
                    className="flex items-center gap-2 text-small font-medium text-ink"
                  >
                    <FoldedNote className="h-4 w-4 shrink-0 text-clay" />
                    {t("conversations.thread.composerLabel")}
                  </label>
                  <textarea
                    id="message-body"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    className="w-full resize-none rounded-field border border-rule bg-paper px-3 py-2 text-body text-ink placeholder:text-ink-muted transition-colors focus:border-clay"
                  />
                  <div className="flex flex-col gap-3">
                    <Button type="submit" disabled={sendMutation.isPending || draft.trim() === ""}>
                      {sendMutation.isPending
                        ? t("conversations.thread.sending")
                        : t("conversations.thread.send")}
                    </Button>
                    {sendMutation.isError && (
                      <p role="alert" className="text-small text-oxblood">
                        {t("conversations.thread.sendError")}
                      </p>
                    )}
                  </div>
                </div>
              </form>
            ) : (
              <p className="text-small text-ink-muted">{t("conversations.thread.noComposer")}</p>
            )}

            {active && (
              <section
                aria-labelledby="close-heading"
                className="flex flex-col gap-3 border-t border-rule pt-6"
              >
                <h2 id="close-heading" className="font-serif text-h2 text-ink">
                  {t("conversations.close.heading")}
                </h2>
                <p className="text-small text-ink-muted">{t("conversations.close.intro")}</p>
                <div>
                  <Button variant="secondary" onClick={() => setConfirmingClose(true)}>
                    {t("conversations.close.button")}
                  </Button>
                </div>

                {/* The neutral close, confirmed in a focus-trapped dialog —
                    a stray tap can never end a conversation (§5). */}
                <Dialog
                  open={confirmingClose}
                  onClose={() => setConfirmingClose(false)}
                  title={t("conversations.close.heading")}
                  footer={
                    <>
                      <Button
                        variant="secondary"
                        disabled={closeMutation.isPending}
                        onClick={() => setConfirmingClose(false)}
                      >
                        {t("conversations.close.confirmNo")}
                      </Button>
                      <Button
                        disabled={closeMutation.isPending}
                        onClick={() => {
                          setConfirmingClose(false);
                          closeMutation.mutate();
                        }}
                      >
                        {closeMutation.isPending
                          ? t("conversations.close.closing")
                          : t("conversations.close.confirmYes")}
                      </Button>
                    </>
                  }
                >
                  <p>{t("conversations.close.confirmText")}</p>
                  {closeMutation.isError && (
                    <p role="alert" className="mt-2 text-small text-oxblood">
                      {t("conversations.close.error")}
                    </p>
                  )}
                </Dialog>

                {/* M5 safety controls (spec §3): block ends this conversation
                    neutrally; report is internal (DSA Art. 16). The block is
                    never revealed to the other member. */}
                <SafetyMenu userId={conversation.withUser.userId} onBlocked={invalidateThread} />
              </section>
            )}
          </div>
        </div>
      ) : null}

      <footer className="border-t border-rule pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("conversations.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}