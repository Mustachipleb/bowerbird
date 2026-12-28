import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { CandidateFacts } from "~/components/introductions/CandidateFacts";
import { IntroductionCard } from "~/components/introductions/IntroductionCard";
import { MemberShell } from "~/components/shell/MemberShell";
import { EmptyState } from "~/components/ui/EmptyState";
import { NotebookVignette, PerchedBird, Sprig } from "~/components/ui/motifs";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";

/**
 * The daily introductions (M3, spec §4.2/§4.3): up to five candidates a day,
 * each with the concrete declarations behind the introduction (why bullets —
 * never a score), and the day's single bilateral "yes". No deck, no swipe,
 * no pass, no counts, no streaks; an empty pool says so kindly and nothing
 * more (docs/design.md §5). Matched pairs surface here (and in the match
 * list) until M4 conversations build on them.
 *
 * Guarded like the rest of the signed-in area: while the session resolves,
 * the matching queries stay disabled, so a signed-out visitor never fetches
 * introduction data.
 */
export default function IntroductionsPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {() => (
        <MemberShell locale={locale}>
        <IntroductionsContent locale={locale} />
        </MemberShell>
      )}
    </RequireSession>
  );
}

function IntroductionsContent({ locale }: { locale: Locale }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const setQuery = useQuery({
    queryKey: ["introductions/today"],
    queryFn: () => api.getTodayIntroductions(),
  });
  const matchesQuery = useQuery({ queryKey: ["matches"], queryFn: () => api.listMatches() });
  // M4: matched entries link toward their conversation (keyed by match id).
  // Same cache entry as the conversations list — one fetch, shared.
  const conversationsQuery = useQuery({
    queryKey: ["conversations", "all"],
    queryFn: () => api.listConversations(),
  });

  const interestMutation = useMutation({
    mutationFn: (toUserId: string) => api.expressInterest(toUserId),
    onSuccess: () => {
      // The response is identical whether or not the recipient reciprocated
      // (spec §4.3 — no leakage), so the truth is refetched: today's set
      // (interest-used / pending / closure), the match list, and the
      // conversations — a mutual yes opens a conversation in the same
      // transaction, and the matches section links toward it (screenshot
      // tour, 2026-12-27: without this the "Open gesprek" link never
      // appeared after an in-place match).
      void queryClient.invalidateQueries({ queryKey: ["introductions/today"] });
      void queryClient.invalidateQueries({ queryKey: ["matches"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const set = setQuery.data;
  const matches = matchesQuery.data?.matches ?? [];
  const matchedIds = new Set(matches.map((match) => match.withUser.userId));

  return (
    <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
      <PageHeader title={t("introductions.title")} lede={t("introductions.intro")} className="pt-4" />

      {setQuery.isLoading ? (
        <p className="text-body text-ink-muted">{t("introductions.loading")}</p>
      ) : setQuery.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : set !== undefined ? (
        <div className="flex flex-col gap-4">
          {/* While resting, today is the calm line alone: the closure and
              interest-used notices describe a set that is not there (a
              pending interest is the member's own open loop and stays). */}
          {!set.resting && set.closure !== null && (
            <Notice
              role="status"
              variant={set.closure.outcome === "matched" ? "success" : "info"}
            >
              {set.closure.outcome === "matched"
                ? t("introductions.closure.matched")
                : t("introductions.closure.closed")}
            </Notice>
          )}
          {set.pendingInterest !== null && (
            <Notice role="status" variant="info">
              {t("introductions.pending", {
                date: new Date(set.pendingInterest.expiresAt).toLocaleDateString(i18n.language),
              })}
            </Notice>
          )}
          {!set.resting && set.outgoingInterestUsed && (
            <Notice role="status" variant="info">
              {t("introductions.interestUsed")}
            </Notice>
          )}
          {interestMutation.isError && (
            <p role="alert" className="text-small text-oxblood">
              {t("introductions.interestError")}
            </p>
          )}

          {set.resting ? (
            // Resting mode (IDEAS.MD idea 6): one calm line — the rest is
            // the state, not a problem to fix. No empty-day motif, no
            // "come back tomorrow" nag (spec §2/§6).
            <EmptyState
              title={t("introductions.resting")}
              motif={<Sprig className="h-9 w-9 text-ink-muted" />}
            />
          ) : set.introductions.length === 0 ? (
            // A composed empty day — intentional, not broken (§6). The
            // perched bird keeps the quiet moment kind (P6-4).
            <EmptyState
              title={t("introductions.empty")}
              motif={<PerchedBird className="h-9 w-9 text-ink-muted" />}
            />
          ) : (
            set.introductions.map((introduction, index) => (
              <IntroductionCard
                key={introduction.candidate.userId}
                candidate={introduction.candidate}
                why={introduction.why}
                number={index + 1}
                total={set.introductions.length}
                disabled={set.outgoingInterestUsed}
                sending={
                  interestMutation.isPending &&
                  interestMutation.variables === introduction.candidate.userId
                }
                matched={matchedIds.has(introduction.candidate.userId)}
                onYes={(userId) => interestMutation.mutate(userId)}
                onBlocked={() => {
                  // A block hides the candidate in both directions —
                  // refetch today's set (the read-time filter drops the
                  // card) and the match list.
                  void queryClient.invalidateQueries({ queryKey: ["introductions/today"] });
                  void queryClient.invalidateQueries({ queryKey: ["matches"] });
                }}
              />
            ))
          )}

          {set.outgoingInterestUsed && (
            /* Closing the notebook (P6-5, HANDOFF §5B): the deliberate
               end-of-day moment — a closed notebook and calm copy above a
               quiet rule. No "come back tomorrow", no streak, no nagging;
               the one-yes-per-day behaviour is unchanged, this is only the
               day's last page being turned. */
            <aside className="flex flex-col items-center gap-3 border-t border-rule pt-6 text-center">
              <NotebookVignette className="h-8 w-8 text-clay" />
              <p className="caption-serif max-w-prose text-body text-ink-muted">
                {t("introductions.dayClosed")}
              </p>
            </aside>
          )}

          {matches.length > 0 && (
            <section
              className="flex flex-col gap-4 border-t border-rule pt-6"
              aria-labelledby="matches-heading"
            >
              <h2 id="matches-heading" className="font-serif text-h2 text-ink">
                {t("introductions.matches.title")}
              </h2>
              {matches.map((match) => {
                const conversation = conversationsQuery.data?.conversations.find(
                  (candidate) => candidate.matchId === match.id,
                );
                return (
                  <article
                    key={match.id}
                    aria-label={t("introductions.matches.entry")}
                    className="rounded-card border border-olive/30 bg-olive-soft p-4"
                  >
                    <CandidateFacts candidate={match.withUser} />
                    {conversation !== undefined && (
                      <Link
                        to={`/${locale}/conversations/${conversation.id}`}
                        className="mt-2 inline-block text-small font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
                      >
                        {t("introductions.matches.openConversation")}
                      </Link>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </div>
      ) : null}

      <footer className="border-t border-rule pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("introductions.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}