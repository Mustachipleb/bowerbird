import type { ReactNode } from "react";
import { CollectedDots } from "~/components/ui/motifs";

/**
 * EmptyState (docs/design.md §3.4/§6): quiet states look intentional and
 * kind, not broken or pushy — a motif, short copy, and at most one optional
 * action. No urgency, no "come back tomorrow" nagging, no counters.
 *
 * The motif is a caller's choice from the family (character pass P6-4):
 * collected dots by default; a state may bring its own moment (a folded
 * note for an empty thread, a perched bird for a quiet day).
 */

export interface EmptyStateProps {
  title: ReactNode;
  body?: ReactNode;
  /** One optional, calm action (link or button) — never a loop. */
  action?: ReactNode;
  /** Decorative motif for this state (default: collected dots). */
  motif?: ReactNode;
  className?: string;
}

export function EmptyState({ title, body, action, motif, className = "" }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center gap-4 rounded-card border border-rule bg-panel px-6 py-10 text-center ${className}`.trim()}
    >
      {motif ?? <CollectedDots className="h-6 w-16 text-ink-muted" />}
      <h2 className="font-serif text-h3 text-ink">{title}</h2>
      {body !== undefined ? <p className="max-w-prose text-body text-ink-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export default EmptyState;