import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { isSupportedLocale } from "~/i18n/locales";
import { useSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { InviteSection } from "~/components/InviteSection";
import { PasskeySection } from "~/components/PasskeySection";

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

  const { session, isLoading } = useSession();

  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      // The cookie is gone; tell the shared session query so every view
      // updates without a refetch round-trip.
      queryClient.setQueryData(["session"], null);
      navigate(`/${locale}`);
    },
  });

  if (isLoading) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-prose items-center p-6">
        <p className="text-stone-500">{t("account.loading")}</p>
      </main>
    );
  }

  // No session (signed out, expired, or the query failed) → the join page.
  if (session === null || session === undefined) {
    // Exception: right after a successful logout, onSuccess is navigating to
    // the landing page. The guard must not hijack that navigation (it would
    // replace it with the join page) — render nothing until we land there.
    if (logoutMutation.isSuccess) return null;
    return <Navigate to={`/${locale}/join`} replace />;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-3 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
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

      <PasskeySection />
      <InviteSection />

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
  );
}
