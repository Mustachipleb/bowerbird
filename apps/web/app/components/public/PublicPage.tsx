import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Locale } from "@bowerbird/contracts";

import { PublicFooter } from "~/components/PublicFooter";
import { PageHeader } from "~/components/ui/PageHeader";

/**
 * PublicPage (docs/design.md §5): the shared reading layout for the public
 * promise pages (funding, safety, guidelines, transparency) — Prose-width
 * article, editorial heading rhythm, and a sticky "On this page" TOC
 * sidebar on desktop (hidden below `lg`; the page is short enough to read
 * linearly on a phone). The default footer is the shared public navigation.
 *
 * Sections are announced, not just listed: every entry anchors to the
 * section's existing `id`, so headings and landmarks stay the source of
 * truth and the TOC adds navigation on top.
 */

export interface TocItem {
  id: string;
  label: ReactNode;
}

export interface PublicPageProps {
  locale: Locale;
  title: ReactNode;
  lede?: ReactNode;
  /** "On this page" entries; omit (or pass empty) for a plain reading page. */
  sections?: TocItem[];
  children: ReactNode;
  /** Override the default `PublicFooter` (rare — prefer the default). */
  footer?: ReactNode;
  /** Set the lede's first letter as a publication drop cap (P6-2). */
  ledeDropCap?: boolean;
}

export function PublicPage({
  locale,
  title,
  lede,
  sections,
  children,
  footer,
  ledeDropCap = false,
}: PublicPageProps) {
  const { t } = useTranslation();

  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-6 pt-10 pb-6">
      <div className="flex flex-1 flex-col gap-10 lg:flex-row lg:gap-16">
        {/* The reading column as paper (P6-2): subtle grain, and from `md`
            up a field-notebook margin rule down its left edge. */}
        <article className="paper-grain margin-rule mx-auto w-full max-w-prose flex-1 md:pl-10">
          <PageHeader title={title} lede={lede} ledeClassName={ledeDropCap ? "drop-cap" : undefined} />
          <div className="mt-8 flex flex-col gap-8">{children}</div>
        </article>

        {sections !== undefined && sections.length > 0 ? (
          <nav
            aria-label={t("publicPage.onThisPage")}
            className="hidden w-52 shrink-0 lg:block"
          >
            <div className="sticky top-8 flex flex-col gap-3 border-l border-rule pl-4">
              <p className="text-eyebrow font-medium text-ink-muted uppercase">
                {t("publicPage.onThisPage")}
              </p>
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="text-small text-ink-muted underline-offset-4 transition-colors hover:text-clay hover:underline"
                >
                  {section.label}
                </a>
              ))}
            </div>
          </nav>
        ) : null}
      </div>

      {footer ?? <PublicFooter locale={locale} />}
    </main>
  );
}

export default PublicPage;