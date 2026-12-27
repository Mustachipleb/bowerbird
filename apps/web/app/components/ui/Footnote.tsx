import type { ReactNode } from "react";

import { Sprig } from "~/components/ui/motifs";

/**
 * Footnote-style aside (character pass P6-2, HANDOFF §5A): marginalia —
 * sprig marker, hairline rule, italic serif. For the honest caveats and
 * publication notes that a field notebook carries in its margins.
 */
export function Footnote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <aside className={`footnote-aside flex items-start gap-3 pl-4 ${className}`.trim()}>
      <Sprig className="mt-0.5 h-4 w-4 shrink-0 text-clay" />
      <p className="caption-serif text-small leading-relaxed text-ink-muted">{children}</p>
    </aside>
  );
}

export default Footnote;