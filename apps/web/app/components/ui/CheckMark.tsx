/**
 * CheckMark (docs/design.md §5): the olive check used by the public
 * promise lists — the anti-pattern list marks with an olive check instead
 * of a `×` glyph, so "what we promise" reads as one quiet, positive list.
 * Decorative by contract (aria-hidden): the list text carries the meaning,
 * colour is never the sole signal.
 */
export function CheckMark({ className = "h-5 w-5 shrink-0 text-olive" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export default CheckMark;