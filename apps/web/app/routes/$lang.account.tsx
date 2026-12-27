import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { isSupportedLocale } from "~/i18n/locales";
import { clearUserScopedQueries, RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { DataSection } from "~/components/DataSection";
import { InviteSection } from "~/components/InviteSection";
import { NotificationSettings } from "~/components/NotificationSettings";
import { PasskeySection } from "~/components/PasskeySection";
import { TrustSection } from "~/components/TrustSection";
import { MemberShell } from "~/components/shell/MemberShell";

/**
 * The signed-in area (M1 identity + M2 entry point): who you are, the bower
 * editor, sign out, passkeys, and the invite budget. Everything here is
 * account plumbing — matching arrives in M3.
 */
export default function AccountPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      // The cookie is gone. Drop the member's cached data (profile, photos,
      // passkeys, invite balance — audit F5) so it can never be served to
      // the next person who signs in on this tab, tell the shared session
      // query so every view updates without a refetch round-trip, then go
      // home.
      clearUserScopedQueries(queryClient);
      queryClient.setQueryData(["session"], null);
      navigate(`/${locale}`);
    },
  });

  // Account erasure (GDPR Art. 17, TODO P3-4): same post-state as logout —
  // the session rows are gone, so the cached member data is dropped and the
  // member lands home. The guard below keeps RequireSession from hijacking
  // the navigation with a redirect to the join page.
  const eraseMutation = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: () => {
      clearUserScopedQueries(queryClient);
      queryClient.setQueryData(["session"], null);
      navigate(`/${locale}`);
    },
  });

  // Exception (kept from the old guard): right after a successful logout or
  // erasure, onSuccess is navigating to the landing page — the guard must
  // not hijack that navigation with a redirect to the join page. Render
  // nothing until we land there.
  if (logoutMutation.isSuccess || eraseMutation.isSuccess) return null;

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {(session) => (
        <MemberShell locale={locale}>
        <main id="main" className="mx-auto flex w-full max-w-prose flex-1 flex-col gap-6 p-6">
          <header className="flex flex-col gap-3 pt-8">
            <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">
              Bowerbird
            </p>
            <h1 className="text-3xl font-semibold text-balance">{t("account.title")}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-emerald-800 px-2.5 py-0.5 font-medium text-white">
                {session.role === "admin" ? t("account.roleAdmin") : t("account.roleMember")}
              </span>
              <span className="text-stone-600">{session.email}</span>
              <span className="text-stone-400" aria-hidden>
                ·
              </span>
              <span className="text-stone-600">{t(`locale.${session.locale}`)}</span>
            </div>
          </header>

          <div className="rounded-lg border border-emerald-800 bg-emerald-50 p-4">
            <p className="font-medium text-emerald-900">{t("bower.title")}</p>
            <p className="mt-1 text-sm text-emerald-900">{t("bower.accountCta")}</p>
            <Link
              to={`/${locale}/bower`}
              className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
            >
              {t("bower.openBower")}
            </Link>
          </div>

          <div className="rounded-lg border border-stone-200 p-4">
            <p className="font-medium">{t("introductions.title")}</p>
            <p className="mt-1 text-sm text-stone-600">{t("introductions.accountCta")}</p>
            <Link
              to={`/${locale}/introductions`}
              className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
            >
              {t("introductions.openIntroductions")}
            </Link>
          </div>

          <div className="rounded-lg border border-stone-200 p-4">
            <p className="font-medium">{t("conversations.title")}</p>
            <p className="mt-1 text-sm text-stone-600">{t("conversations.accountCta")}</p>
            <Link
              to={`/${locale}/conversations`}
              className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
            >
              {t("conversations.openConversations")}
            </Link>
          </div>

          <PasskeySection />
          <InviteSection />
          <NotificationSettings />
          <TrustSection />
          <DataSection
            onErase={() => eraseMutation.mutate()}
            erasing={eraseMutation.isPending}
            eraseError={eraseMutation.isError}
          />

          {session.role === "admin" && (
            <div className="rounded-lg border border-stone-200 p-4">
              <p className="font-medium">{t("admin.title")}</p>
              <p className="mt-1 text-sm text-stone-600">{t("admin.intro")}</p>
              <Link
                to={`/${locale}/admin`}
                className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
              >
                {t("admin.queueTitle")}
              </Link>
            </div>
          )}

          <div className="rounded-lg border border-stone-200 p-4">
            <p className="font-medium">{t("transparency.title")}</p>
            <p className="mt-1 text-sm text-stone-600">{t("transparency.intro")}</p>
            <Link
              to={`/${locale}/transparency`}
              className="mt-2 inline-block text-sm font-medium text-emerald-900 underline underline-offset-4"
            >
              {t("transparency.open")}
            </Link>
          </div>

          <div className="flex flex-col gap-3 border-t border-stone-200 pt-6">
            <div>
              <Button
                variant="secondary"
                disabled={logoutMutation.isPending}
                onClick={() => logoutMutation.mutate()}
              >
                {logoutMutation.isPending ? t("account.signingOut") : t("account.signOut")}
              </Button>
            </div>
            <p className="text-sm text-stone-500">
              <Link to={`/${locale}`} className="underline underline-offset-4">
                {t("account.backHome")}
              </Link>
            </p>
          </div>
        </main>
        </MemberShell>
      )}
    </RequireSession>
  );
}
