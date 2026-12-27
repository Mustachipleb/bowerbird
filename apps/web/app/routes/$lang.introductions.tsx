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

/**
 * The daily introductions (M3, spec §4.2/§4.3): up to five candidates a day,
 * each with the concrete declarations behind the introduction (why bullets —
 * never a score), and the day's single bilateral "yes". No deck, no swipe,
 * no pass, no counts, no streaks; an empty pool says so kindly and nothing
 * more. Matched pairs surface here (and in the match list) until M4
 * conversations build on them.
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
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("introductions.title")}</h1>
        <p className="text-stone-600">{t("introductions.intro")}</p>
      </header>

      {setQuery.isLoading ? (
        <p className="text-stone-500">{t("introductions.loading")}</p>
      ) : setQuery.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : set !== undefined ? (
        <div className="flex flex-col gap-4">
          {set.closure !== null && (
            <p
              role="status"
              className="rounded-md border border-emerald-800 bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              {set.closure.outcome === "matched"
                ? t("introductions.closure.matched")
                : t("introductions.closure.closed")}
            </p>
          )}
          {set.pendingInterest !== null && (
            <p
              role="status"
              className="rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700"
            >
              {t("introductions.pending", {
                date: new Date(set.pendingInterest.expiresAt).toLocaleDateString(i18n.language),
              })}
            </p>
          )}
          {set.outgoingInterestUsed && (
            <p
              role="status"
              className="rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700"
            >
              {t("introductions.interestUsed")}
            </p>
          )}
          {interestMutation.isError && (
            <p role="alert" className="text-sm text-red-700">
              {t("introductions.interestError")}
            </p>
          )}

          {set.introductions.length === 0 ? (
            <p className="text-stone-600">{t("introductions.empty")}</p>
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

          {matches.length > 0 && (
            <section
              className="flex flex-col gap-4 border-t border-stone-200 pt-6"
              aria-labelledby="matches-heading"
            >
              <h2 id="matches-heading" className="text-xl font-semibold">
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
                    className="rounded-lg border border-emerald-800 bg-emerald-50 p-4"
                  >
                    <CandidateFacts candidate={match.withUser} />
                    {conversation !== undefined && (
                      <Link
                        to={`/${locale}/conversations/${conversation.id}`}
                        className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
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

      <footer className="border-t border-stone-200 pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-sm text-emerald-900 underline underline-offset-4"
        >
          {t("introductions.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}
