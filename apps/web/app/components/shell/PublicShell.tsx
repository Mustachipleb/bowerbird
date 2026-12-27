import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { LanguageSwitcher } from "~/components/LanguageSwitcher";
import { BowerbirdMark } from "~/components/ui/motifs";

/**
 * Public shell (docs/design.md §4): a slim header — serif wordmark left,
 * the public pages (Funding, Safety, Guidelines, Transparency) and the
 * language switcher right; collapses to a native disclosure menu under
 * `md` (no JS state — <details> is keyboard- and AT-accessible).
 *
 * The footer stays page-owned: every public page renders the shared
 * `PublicFooter` inside its <main>, so a page keeps exactly one footer
 * wherever it is rendered from (and the page tests keep seeing it).
 */
export function PublicHeader({ locale }: { locale: Locale }) {
  const { t } = useTranslation();

  const links = [
    { to: `/${locale}/how-it-works`, label: t("footer.howItWorks") },
    { to: `/${locale}/funding`, label: t("footer.funding") },
    { to: `/${locale}/safety`, label: t("footer.safety") },
    { to: `/${locale}/guidelines`, label: t("footer.guidelines") },
    { to: `/${locale}/transparency`, label: t("footer.transparency") },
  ] as const;

  const linkClass = "text-small font-medium text-ink transition-colors hover:text-clay";

  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
        {/* Wordmark lockup: the brand mark beside the name (HANDOFF §5A).
            The mark is decorative; the text carries the name. */}
        <Link
          to={`/${locale}`}
          className="flex items-center gap-2.5 font-serif text-h3 font-medium text-ink transition-colors hover:text-clay"
        >
          <BowerbirdMark className="h-7 w-7 shrink-0 text-clay" />
          Bowerbird
        </Link>

        <div className="flex items-center gap-3">
          <nav aria-label={t("nav.main")} className="hidden items-center gap-5 md:flex">
            {links.map((link) => (
              <Link key={link.to} to={link.to} className={linkClass}>
                {link.label}
              </Link>
            ))}
            <LanguageSwitcher />
          </nav>

          <details className="relative md:hidden">
            <summary className="cursor-pointer rounded-field px-2 py-1.5 text-small font-medium text-ink">
              {t("nav.menu")}
            </summary>
            <div className="absolute right-0 z-40 mt-2 flex w-64 flex-col gap-3 rounded-card border border-rule bg-surface p-4 shadow-float">
              <nav aria-label={t("nav.main")} className="flex flex-col gap-2">
                {links.map((link) => (
                  <Link key={link.to} to={link.to} className={linkClass}>
                    {link.label}
                  </Link>
                ))}
              </nav>
              <LanguageSwitcher />
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

export function PublicShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <>
      <PublicHeader locale={locale} />
      {children}
    </>
  );
}

export default PublicShell;
