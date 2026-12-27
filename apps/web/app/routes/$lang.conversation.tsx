import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Locale, SessionResponse } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { SafetyMenu } from "~/components/SafetyMenu";
import { CandidateFacts } from "~/components/introductions/CandidateFacts";
import { ConversationPrompt } from "~/components/conversations/ConversationPrompt";
import { MemberShell } from "~/components/shell/MemberShell";

/**
 * One conversation thread (M4, spec §4.5): the shared-prompt opener, the
 * message list and the composer, plus the two lifecycle actions — the
 * one-tap graceful close (neutral for both, confirmed inline so a stray tap
 * can't end a conversation) and restoring from the archive.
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
    <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("conversations.thread.title")}</h1>
        <Link
          to={`/${locale}/conversations`}
          className="text-sm text-emerald-900 underline underline-offset-4"
        >
          {t("conversations.thread.backToList")}
        </Link>
      </header>

      {conversationQuery.isLoading ? (
        <p className="text-stone-500">{t("conversations.loading")}</p>
      ) : conversationQuery.isError ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-sm text-red-700">
            {t("conversations.thread.notFound")}
          </p>
          <Link
            to={`/${locale}/conversations`}
            className="text-sm font-medium text-emerald-900 underline underline-offset-4"
          >
            {t("conversations.thread.backToList")}
          </Link>
        </div>
      ) : conversation !== undefined ? (
        <>
          <section aria-label={t("conversations.thread.withAria")} className="flex flex-col gap-3">
            <CandidateFacts candidate={conversation.withUser} />
            <ConversationPrompt prompt={conversation.prompt} />
          </section>

          {conversation.status === "closed" && (
            <p
              role="status"
              className="rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700"
            >
              {t("conversations.thread.closedBanner")}
            </p>
          )}
          {conversation.status === "archived" && (
            <div className="flex flex-col gap-3 rounded-md border border-stone-200 bg-stone-50 p-3">
              <p role="status" className="text-sm text-stone-700">
                {t("conversations.thread.archivedBanner")}
              </p>
              <Button disabled={restoreMutation.isPending} onClick={() => restoreMutation.mutate()}>
                {restoreMutation.isPending
                  ? t("conversations.archived.restoring")
                  : t("conversations.archived.restore")}
              </Button>
              {restoreMutation.isError && (
                <p role="alert" className="text-sm text-red-700">
                  {t("conversations.archived.error")}
                </p>
              )}
            </div>
          )}

          <section aria-labelledby="messages-heading" className="flex flex-col gap-3">
            <h2 id="messages-heading" className="text-xl font-semibold">
              {t("conversations.thread.messagesTitle")}
            </h2>
            {messagesQuery.isLoading ? (
              <p className="text-stone-500">{t("conversations.loading")}</p>
            ) : messagesQuery.isError ? (
              <p role="alert" className="text-sm text-red-700">
                {t("conversations.error")}
              </p>
            ) : (messagesQuery.data?.messages.length ?? 0) === 0 ? (
              <p className="text-stone-600">{t("conversations.thread.messagesEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {(messagesQuery.data?.messages ?? []).map((message) => {
                  const mine = message.senderId === session.id;
                  return (
                    <li
                      key={message.id}
                      className={
                        mine
                          ? "self-end rounded-lg bg-emerald-800 p-3 text-sm text-white"
                          : "self-start rounded-lg bg-stone-100 p-3 text-sm"
                      }
                    >
                      <p className="text-xs opacity-75">
                        {mine ? t("conversations.thread.you") : t("conversations.thread.them")} ·{" "}
                        {new Date(message.createdAt).toLocaleTimeString(i18n.language, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-pretty">{message.body}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {active ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const body = draft.trim();
                if (body === "") return;
                sendMutation.mutate(body);
                setDraft("");
              }}
            >
              <label htmlFor="message-body" className="text-sm font-medium">
                {t("conversations.thread.composerLabel")}
              </label>
              <textarea
                id="message-body"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={3}
                maxLength={2000}
                className="w-full rounded-md border border-stone-300 p-3 text-sm"
              />
              <div className="flex flex-col gap-3">
                <Button type="submit" disabled={sendMutation.isPending || draft.trim() === ""}>
                  {sendMutation.isPending
                    ? t("conversations.thread.sending")
                    : t("conversations.thread.send")}
                </Button>
                {sendMutation.isError && (
                  <p role="alert" className="text-sm text-red-700">
                    {t("conversations.thread.sendError")}
                  </p>
                )}
              </div>
            </form>
          ) : (
            <p className="text-sm text-stone-500">{t("conversations.thread.noComposer")}</p>
          )}

          {active && (
            <section
              aria-labelledby="close-heading"
              className="flex flex-col gap-3 border-t border-stone-200 pt-6"
            >
              <h2 id="close-heading" className="text-xl font-semibold">
                {t("conversations.close.heading")}
              </h2>
              {confirmingClose ? (
                <div className="flex flex-col gap-3 rounded-md border border-stone-200 bg-stone-50 p-3">
                  <p className="text-sm text-stone-700">{t("conversations.close.confirmText")}</p>
                  <div className="flex flex-wrap gap-3">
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
                    <Button variant="secondary" onClick={() => setConfirmingClose(false)}>
                      {t("conversations.close.confirmNo")}
                    </Button>
                  </div>
                  {closeMutation.isError && (
                    <p role="alert" className="text-sm text-red-700">
                      {t("conversations.close.error")}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-sm text-stone-600">{t("conversations.close.intro")}</p>
                  <Button variant="secondary" onClick={() => setConfirmingClose(true)}>
                    {t("conversations.close.button")}
                  </Button>
                </>
              )}

              {/* M5 safety controls (spec §3): block ends this conversation
                  neutrally; report is internal (DSA Art. 16). The block is
                  never revealed to the other member. */}
              <SafetyMenu userId={conversation.withUser.userId} onBlocked={invalidateThread} />
            </section>
          )}
        </>
      ) : null}

      <footer className="border-t border-stone-200 pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-sm text-emerald-900 underline underline-offset-4"
        >
          {t("conversations.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}
