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
      className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-12 px-6 py-12 md:gap-16 md:py-20"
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
            never focusable (design.md §3.4). Lightening pass: the large
            gesture carries the softer olive, terracotta stays in the small
            accents — lighter visual weight on the page. */}
        <div aria-hidden="true" className="hidden justify-self-center md:block">
          <BowerArc className="h-40 w-64 text-olive" />
          <div className="mt-2 flex items-end justify-center gap-6">
            <Sprig className="h-16 w-16 text-clay" />
            <CollectedDots className="h-6 w-24 text-ink-muted" />
            <Sprig className="h-16 w-16 -scale-x-100 text-clay" />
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

      {/* Common landing-page structure (review feedback 2026-12-27): how it
          works, the promises, and a small FAQ — all inside the spec's
          anti-pattern rules: no metrics, no urgency, no social-proof
          counters, no invented claims. */}
      <section aria-labelledby="how-title" className="flex flex-col gap-8 border-t border-rule pt-10">
        <h2 id="how-title" className="font-serif text-h2 text-ink">
          {t("landing.howTitle")}
        </h2>
        <ol className="grid gap-8 md:grid-cols-3">
          {(["step1", "step2", "step3"] as const).map((step, index) => (
            <li key={step} className="flex flex-col gap-2">
              <p aria-hidden="true" className="font-serif text-eyebrow text-clay">
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="font-serif text-h3 text-ink">{t(`landing.${step}Title`)}</h3>
              <p className="text-body text-pretty text-ink-muted">{t(`landing.${step}Body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="not-title" className="flex flex-col gap-6 border-t border-rule pt-10">
        <h2 id="not-title" className="font-serif text-h2 text-ink">
          {t("landing.notTitle")}
        </h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {(["notSwiping", "notScores", "notUrgency", "notAds"] as const).map((key) => (
            <li key={key} className="flex items-start gap-3 text-body text-ink">
              {/* Olive checkmark — the promises list uses checkmarks, never
                  the × of an anti-pattern report (design.md §5). */}
              <svg
                aria-hidden="true"
                focusable="false"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-1.5 size-4 shrink-0 text-olive"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              <span>{t(`landing.${key}`)}</span>
            </li>
          ))}
        </ul>
        <p>
          <Link
            to={`/${locale}/funding`}
            className="text-body font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("landing.notMore")}
          </Link>
        </p>
      </section>

      <section aria-labelledby="faq-title" className="flex flex-col gap-4 border-t border-rule pt-10">
        <h2 id="faq-title" className="font-serif text-h2 text-ink">
          {t("landing.faqTitle")}
        </h2>
        <div className="max-w-prose">
          {(["free", "invite", "intro", "data", "lang"] as const).map((key) => (
            <details key={key} className="border-b border-rule py-3">
              <summary className="cursor-pointer font-serif text-h3 text-ink">
                {t(`landing.faq.${key}Q`)}
              </summary>
              <p className="pt-2 text-body text-pretty text-ink-muted">{t(`landing.faq.${key}A`)}</p>
            </details>
          ))}
        </div>
      </section>

      <PublicFooter locale={locale} />
    </main>
  );
}

export default LandingPage;