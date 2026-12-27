import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { useSession } from "~/lib/session";
import { IntakeForm } from "~/components/IntakeForm";
import { PublicFooter } from "~/components/PublicFooter";
import { Notice } from "~/components/ui/Notice";
import { BowerArc, CollectedDots, Sprig } from "~/components/ui/motifs";

/**
 * Landing page — redesigned per docs/design.md §5 ("the naturalist's field
 * notebook, in warm ink"):
 *
 * - signed out: two-column hero on desktop — the pitch and the two doors as
 *   distinct cards (each with a one-line expectation) on the left, a
 *   botanical/bower motif composition on the right; single column on
 *   mobile. The interest form sits below a rule as a quieter path, with
 *   the "no queue number" promise as a small notice (spec §3.1 — no queue
 *   position is offered or implied).
 * - signed in: a quiet welcome card pointing at the account page — the
 *   interest form disappears too (members are already in the community).
 *
 * No hero metrics, no urgency, no social proof counters — the anti-
 * gamification posture is part of the copy, not just the backend.
 */
export function LandingPage({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const { session, isLoading } = useSession();

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-10 px-6 py-10 md:gap-14 md:py-16"
    >
      <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex flex-col gap-8">
          <header className="flex flex-col gap-3">
            <p className="font-serif text-eyebrow font-medium tracking-wide text-clay uppercase">
              Bowerbird
            </p>
            <h1 className="font-serif text-display text-balance text-ink">{t("landing.title")}</h1>
            <p className="max-w-prose text-body text-pretty text-ink-muted">{t("landing.body")}</p>
          </header>

          {isLoading ? (
            <p className="text-body text-ink-muted">{t("account.loading")}</p>
          ) : session ? (
            <section className="rounded-card border border-rule bg-surface p-5">
              <p className="text-body text-ink">{t("landing.signedInAs", { email: session.email })}</p>
              <p className="mt-3">
                <Link
                  to={`/${locale}/account`}
                  className="text-body font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
                >
                  {t("landing.goToAccount")}
                </Link>
              </p>
            </section>
          ) : (
            <section className="grid gap-4 sm:grid-cols-2" aria-label={t("landing.doors")}>
              <Link
                to={`/${locale}/invite`}
                className="group flex flex-col gap-1.5 rounded-card border border-rule bg-surface p-5 transition-colors hover:border-clay hover:bg-clay-soft/40"
              >
                <span className="font-serif text-h3 text-ink">{t("landing.haveInvite")}</span>
                <span className="text-small text-ink-muted">{t("landing.haveInviteHint")}</span>
              </Link>
              <Link
                to={`/${locale}/join`}
                className="group flex flex-col gap-1.5 rounded-card border border-rule bg-surface p-5 transition-colors hover:border-clay hover:bg-clay-soft/40"
              >
                <span className="font-serif text-h3 text-ink">{t("landing.areMember")}</span>
                <span className="text-small text-ink-muted">{t("landing.areMemberHint")}</span>
              </Link>
            </section>
          )}
        </div>

        {/* Decorative motif composition — desktop only; never announced,
            never focusable (design.md §3.4). */}
        <div aria-hidden="true" className="hidden justify-self-center md:block">
          <BowerArc className="h-40 w-64 text-clay" />
          <div className="mt-2 flex items-end justify-center gap-6">
            <Sprig className="h-16 w-16 text-olive" />
            <CollectedDots className="h-6 w-24 text-ink-muted" />
            <Sprig className="h-16 w-16 -scale-x-100 text-olive" />
          </div>
        </div>
      </div>

      {session === null ? (
        <section className="flex flex-col gap-4 border-t border-rule pt-10">
          <h2 className="font-serif text-h2 text-ink">{t("landing.interestTitle")}</h2>
          <p className="max-w-prose text-body text-pretty text-ink-muted">{t("landing.interestBody")}</p>
          <Notice variant="info" className="max-w-prose">
            {t("landing.interestNotice")}
          </Notice>
          <div className="max-w-prose">
            <IntakeForm locale={locale} />
          </div>
        </section>
      ) : null}

      <PublicFooter locale={locale} />
    </main>
  );
}

export default LandingPage;