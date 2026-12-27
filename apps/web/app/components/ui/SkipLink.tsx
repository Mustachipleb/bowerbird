/**
 * SkipLink (docs/design.md §6): first focusable element of the document —
 * keyboard/AT users jump straight to the page content. Visible only on
 * focus; the target is `#main` (each page's <main> carries the id).
 */

export interface SkipLinkProps {
  label: string;
  targetId?: string;
}

export function SkipLink({ label, targetId = "main" }: SkipLinkProps) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only rounded-field bg-surface px-4 py-2 text-body font-medium text-clay focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:shadow-float"
    >
      {label}
    </a>
  );
}

export default SkipLink;