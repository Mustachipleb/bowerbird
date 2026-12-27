import type { ReactNode } from "react";

import type { Locale } from "@bowerbird/contracts";

import { PublicHeader } from "~/components/shell/PublicShell";
import { BowerbirdMark, Postmark } from "~/components/ui/motifs";

/**
 * Auth shell (docs/design.md §4): the centred "letter" card — surface +
 * hairline rule + one soft shadow — used by the auth flows (invite, join,
 * check-email, magic-link-error). Minimal copy, one clear action, quiet
 * footer notes; the public header keeps the trust pages and the language
 * switcher one click away.
 *
 * The card is the letter it is (HANDOFF §5B, character pass P6-4): a
 * letterhead row — the brand mark stamped left, a postmark right — on
 * paper-fold creases (`paper-fold`, built CSS only). Everything is
 * decorative and aria-hidden; no fake expiry or urgency anywhere.
 */
export function AuthShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader locale={locale} />
      <main
        id="main"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-6 py-12 md:py-16"
      >
        <div className="paper-fold w-full max-w-lg rounded-card border border-rule bg-surface p-6 shadow-float md:p-10">
          <div className="flex items-start justify-between gap-4">
            <BowerbirdMark className="h-9 w-9 shrink-0 text-clay" />
            <Postmark className="h-11 w-16 shrink-0 text-ink-muted" />
          </div>
          <div className="mt-4 flex flex-col gap-5">{children}</div>
        </div>
      </main>
    </div>
  );
}

export default AuthShell;