import type { ReactNode } from "react";
import { CollectedDots } from "~/components/ui/motifs";

/**
 * EmptyState (docs/design.md §3.4/§6): quiet states look intentional and
 * kind, not broken or pushy — a motif, short copy, and at most one optional
 * action. No urgency, no "come back tomorrow" nagging, no counters.
 */

export interface EmptyStateProps {
  title: ReactNode;
  body?: ReactNode;
  /** One optional, calm action (link or button) — never a loop. */
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, body, action, className = "" }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center gap-4 rounded-card border border-rule bg-panel px-6 py-10 text-center ${className}`.trim()}
    >
      <CollectedDots className="h-6 w-16 text-ink-muted" />
      <h2 className="font-serif text-h3 text-ink">{title}</h2>
      {body !== undefined ? <p className="max-w-prose text-body text-ink-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export default EmptyState;