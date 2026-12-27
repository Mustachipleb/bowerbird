/**
 * Hand-authored decorative motifs (docs/design.md §3.4) — the botanical/
 * bower family of the "naturalist's field notebook" direction.
 *
 * Rules for this file: inline SVG only (no external assets — CSP),
 * `aria-hidden` + `focusable="false"` (decorative, never announced or
 * focusable), `currentColor` strokes/fills (no hard-coded colours, Dark
 * Reader friendly), no text baked into the artwork, and the whole set stays
 * small (< ~12KB combined).
 */

interface MotifProps {
  className?: string;
}

/**
 * A single sprig: stem with paired leaves. The quietest member of the
 * family — good for small accents (EmptyState, Notice, section kickers).
 */
export function Sprig({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className={className}
    >
      <path d="M24 44C24 30 24 16 24 4" />
      <path d="M24 12c-6 0-9-3-9.5-7 5-.5 9 2 9.5 7Z" />
      <path d="M24 12c6 0 9-3 9.5-7-5-.5-9 2-9.5 7Z" />
      <path d="M24 24c-6 0-9-3-9.5-7 5-.5 9 2 9.5 7Z" />
      <path d="M24 24c6 0 9-3 9.5-7-5-.5-9 2-9.5 7Z" />
      <path d="M24 36c-5 0-7.5-2.5-8-6 4.5-.5 7.5 1.5 8 6Z" />
      <path d="M24 36c5 0 7.5-2.5 8-6-4.5-.5-7.5 1.5-8 6Z" />
    </svg>
  );
}

/**
 * The bower arc: a sweeping twig arch with collected objects hanging from
 * it — the product's namesake, drawn as one continuous hairline gesture.
 */
export function BowerArc({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 96 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className={className}
    >
      <path d="M8 60C12 28 32 10 48 10s36 18 40 50" />
      <path d="M24 60c2-18 10-30 24-30s22 12 24 30" />
      {/* collected objects on the arc */}
      <circle cx="30" cy="34" r="2.5" />
      <circle cx="48" cy="22" r="2.5" />
      <circle cx="66" cy="34" r="2.5" />
      <path d="M40 46c1.5-3 4.5-3 6 0s1.5 7-3 7-4.5-4-3-7Z" />
    </svg>
  );
}

/**
 * Collected dots: a small scatter of pebbles/berries — a calm divider or
 * empty-state accent. Deliberately sparse: no counters, no clusters that
 * could read as "collected X of Y".
 */
export function CollectedDots({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 24"
      fill="currentColor"
      className={className}
    >
      <circle cx="12" cy="12" r="2.5" />
      <circle cx="28" cy="8" r="2" />
      <circle cx="42" cy="14" r="2.5" />
      <circle cx="54" cy="9" r="1.75" />
    </svg>
  );
}