import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { useSession } from "~/lib/session";
import { IntakeForm } from "~/components/IntakeForm";
import { LanguageSwitcher } from "~/components/LanguageSwitcher";

/**
 * M1 landing page (replaces the M0 smoke page on /:lang):
 * - signed out: what Bowerbird is, the two doors (invite / member), and the
 *   curated interest form for people without an invite (spec §3.1 — no
 *   queue position is offered or implied);
 * - signed in: a quiet "you're in" state pointing at the account page — the
 *   interest form disappears too (members are already in the community).
 *
 * No hero metrics, no urgency, no social proof counters — the anti-
 * gamification posture is part of the copy, not just the backend.
 */
export function LandingPage({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const { session, isLoading } = useSession();

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col gap-8 p-6">
      <header className="flex flex-col gap-3 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance sm:text-4xl">{t("landing.title")}</h1>
        <p className="text-lg leading-relaxed text-pretty">{t("landing.body")}</p>
      </header>

      {isLoading ? (
        <p className="text-stone-500">{t("account.loading")}</p>
      ) : session ? (
        <section className="rounded-md border border-emerald-800 bg-emerald-50 p-4">
          <p className="text-emerald-900">{t("landing.signedInAs", { email: session.email })}</p>
          <p className="mt-2">
            <Link
              to={`/${locale}/account`}
              className="font-medium text-emerald-900 underline underline-offset-4"
            >
              {t("landing.goToAccount")}
            </Link>
          </p>
        </section>
      ) : (
        <section className="flex flex-col gap-3" aria-label={t("landing.doors")}>
          <Link
            to={`/${locale}/invite`}
            className="rounded-md bg-emerald-800 px-4 py-3 text-center font-medium text-white hover:bg-emerald-900"
          >
            {t("landing.haveInvite")}
          </Link>
          <Link
            to={`/${locale}/join`}
            className="rounded-md border border-emerald-800 px-4 py-3 text-center font-medium text-emerald-900 hover:bg-emerald-50"
          >
            {t("landing.areMember")}
          </Link>
        </section>
      )}

      {session === null ? (
        <section className="flex flex-col gap-4 border-t border-stone-200 pt-8">
          <h2 className="text-xl font-semibold">{t("landing.interestTitle")}</h2>
          <p className="leading-relaxed text-stone-600">{t("landing.interestBody")}</p>
          <IntakeForm locale={locale} />
        </section>
      ) : null}

      <footer className="border-t border-stone-200 pt-6 pb-2">
        <LanguageSwitcher />
      </footer>
    </main>
  );
}

export default LandingPage;
