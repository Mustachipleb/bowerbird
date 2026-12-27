import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { BowerbirdMark } from "~/components/ui/motifs";

/**
 * Member shell (docs/design.md §4) — the signed-in area's navigation:
 *
 * - desktop header: wordmark → Today (introductions), Conversations,
 *   Your bower, with the secondary Account and Safety & support after a
 *   hairline;
 * - mobile: compact top bar (wordmark + Account) plus a bottom nav with
 *   the three primary items — the app's one thumb-reachable navigation;
 * - a quiet trust footer (Safety, Guidelines, Transparency) so the public
 *   promises stay one click away from every member page.
 *
 * No notification bell, no counters, no avatar presence dots — nothing
 * here can feed a gamification loop (spec §2.2). The active item is marked
 * with `aria-current="page"` + a clay top rule + weight, never colour
 * alone (design.md §3.1).
 */
export function MemberShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  const isExact = (to: string): boolean => pathname === `/${locale}${to}`;
  const isPrefix = (to: string): boolean => {
    const path = `/${locale}${to}`;
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  const primary = [
    { to: "/introductions", label: t("nav.today"), active: isExact("/introductions") },
    { to: "/conversations", label: t("conversations.title"), active: isPrefix("/conversations") },
    { to: "/bower", label: t("bower.title"), active: isExact("/bower") },
  ] as const;

  const secondary = [
    { to: "/account", label: t("account.title"), active: isExact("/account") },
    { to: "/safety", label: t("footer.safety"), active: false },
  ] as const;

  const trustLinks = [
    { to: `/${locale}/safety`, label: t("footer.safety") },
    { to: `/${locale}/guidelines`, label: t("footer.guidelines") },
    { to: `/${locale}/transparency`, label: t("footer.transparency") },
  ] as const;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <Link
            to={`/${locale}/account`}
            className="flex items-center gap-2.5 font-serif text-h3 font-medium text-ink transition-colors hover:text-clay"
          >
            <BowerbirdMark className="h-7 w-7 shrink-0 text-clay" />
            Bowerbird
          </Link>

          {/* Desktop: primary set, then a hairline, then the quiet set. */}
          <nav aria-label={t("nav.main")} className="hidden items-center gap-6 md:flex">
            {primary.map((item) => (
              <Link
                key={item.to}
                to={`/${locale}${item.to}`}
                aria-current={item.active ? "page" : undefined}
                className={
                  item.active
                    ? "text-small font-medium text-clay"
                    : "text-small font-medium text-ink transition-colors hover:text-clay"
                }
              >
                {item.label}
              </Link>
            ))}
            <span aria-hidden="true" className="h-4 w-px bg-rule" />
            {secondary.map((item) => (
              <Link
                key={item.to}
                to={`/${locale}${item.to}`}
                aria-current={item.active ? "page" : undefined}
                className={
                  item.active
                    ? "text-small font-medium text-clay"
                    : "text-small text-ink-muted transition-colors hover:text-clay"
                }
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Mobile top bar: the wordmark plus the one secondary that the
              bottom nav does not carry. */}
          <Link
            to={`/${locale}/account`}
            className="text-small font-medium text-ink-muted transition-colors hover:text-clay md:hidden"
          >
            {t("account.title")}
          </Link>
        </div>
      </header>

      {/* pb clears the fixed bottom nav on mobile. */}
      <div className="flex flex-1 flex-col pb-16 md:pb-0">{children}</div>

      <footer className="border-t border-rule">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-6 py-4">
          {/* Footer colophon: the mark stamps the quiet trust links. */}
          <BowerbirdMark className="mr-1 h-5 w-5 shrink-0 text-clay" />
          {trustLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="text-small text-ink-muted underline-offset-4 transition-colors hover:text-clay hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </footer>

      {/* Mobile bottom nav — the three primary items (design.md §4). The
          active item: clay top rule + weight + aria-current, never colour
          alone. Labels are the short forms; ≥44px targets. */}
      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-rule bg-surface md:hidden"
      >
        {primary.map((item) => (
          <Link
            key={item.to}
            to={`/${locale}${item.to}`}
            aria-current={item.active ? "page" : undefined}
            className={
              "flex min-h-14 items-center justify-center border-t-2 text-small " +
              (item.active
                ? "border-clay font-medium text-clay"
                : "border-transparent text-ink-muted")
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export default MemberShell;
