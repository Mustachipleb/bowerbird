import type { ReactNode } from "react";

/**
 * Section eyebrow with a rule and a motif (character pass P6-2, HANDOFF
 * §5A "section eyebrows with a small rule + motif"): the field-notebook
 * kicker — hairline rule, tracked uppercase label, optional small motif.
 */
export function Eyebrow({
  children,
  motif,
  className = "",
}: {
  children: ReactNode;
  motif?: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`flex items-center gap-2.5 text-eyebrow font-medium text-ink-muted uppercase ${className}`.trim()}
    >
      <span aria-hidden="true" className="h-px w-8 shrink-0 bg-rule" />
      {children}
      {motif}
    </p>
  );
}

export default Eyebrow;