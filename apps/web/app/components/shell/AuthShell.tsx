import type { ReactNode } from "react";

import type { Locale } from "@bowerbird/contracts";

import { PublicHeader } from "~/components/shell/PublicShell";
import { BowerbirdMark } from "~/components/ui/motifs";

/**
 * Auth shell (docs/design.md §4): the centred "letter" card — surface +
 * hairline rule + one soft shadow — used by the auth flows (invite, join,
 * check-email, magic-link-error). Minimal copy, one clear action, quiet
 * footer notes; the public header keeps the trust pages and the language
 * switcher one click away.
 *
 * The card is stamped with the brand mark (decorative, aria-hidden) —
 * correspondence as the letter it is (HANDOFF §5B).
 */
export function AuthShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader locale={locale} />
      <main
        id="main"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-6 py-12 md:py-16"
      >
        <div className="w-full max-w-lg rounded-card border border-rule bg-surface p-6 shadow-float md:p-10">
          <BowerbirdMark className="h-9 w-9 text-clay" />
          <div className="mt-4 flex flex-col gap-5">{children}</div>
        </div>
      </main>
    </div>
  );
}

export default AuthShell;
