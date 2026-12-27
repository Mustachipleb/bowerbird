import type { ReactNode } from "react";

/**
 * Pull-quote plate (character pass P6-2, HANDOFF §5A "publication
 * layouts"): an excerpt set as publication typography — double hairlines,
 * italic serif, clay ink. The sentence is real catalogue copy (its own key
 * or an excerpt of the article's), never decorative lorem.
 */
export function PullQuote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <aside className={`pull-quote px-1 py-5 ${className}`.trim()}>
      <p className="text-h2 leading-snug text-clay">{children}</p>
    </aside>
  );
}

export default PullQuote;