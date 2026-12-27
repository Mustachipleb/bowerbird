import type { ReactNode } from "react";
import { Link } from "react-router";

/**
 * PageHeader (docs/design.md §3.4): eyebrow + serif h1 + lede, with an
 * optional back link. The single title pattern for every page so heading
 * order and rhythm stay consistent.
 */

export interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  /** Label + path of a quiet back/home link rendered above the eyebrow. */
  back?: { label: ReactNode; to: string };
  className?: string;
}

export function PageHeader({ eyebrow, title, lede, back, className = "" }: PageHeaderProps) {
  return (
    <header className={`flex flex-col gap-3 ${className}`.trim()}>
      {back !== undefined ? (
        <Link
          to={back.to}
          className="w-fit text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {back.label}
        </Link>
      ) : null}
      {eyebrow !== undefined ? (
        <p className="text-eyebrow font-medium text-ink-muted uppercase">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="font-serif text-h1 text-ink">{title}</h1>
      {lede !== undefined ? <p className="max-w-prose text-body text-ink-muted">{lede}</p> : null}
    </header>
  );
}

export default PageHeader;