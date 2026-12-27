/**
 * Hand-authored decorative motifs (docs/design.md §3.4) — the botanical/
 * bower family of the "naturalist's field notebook" direction, expanded by
 * the character pass (HANDOFF §5A: brand mark + illustration family).
 *
 * Rules for this file: inline SVG only (no external assets — CSP),
 * `aria-hidden` + `focusable="false"` (decorative, never announced or
 * focusable), `currentColor` strokes/fills (no hard-coded colours, Dark
 * Reader friendly), no text baked into the artwork, and the whole set stays
 * small (< ~12KB combined).
 *
 * The set is deliberately small and reused deliberately (HANDOFF §5A):
 * `BowerbirdMark` is the brand colophon (shells, auth stamp, icons); the
 * story motifs (SealedLetter, FoldedNote, NotebookVignette, Key,
 * PerchedBird, PressedLeaf) belong to specific moments — correspondence,
 * the notebook, invitations — not to every card.
 */

interface MotifProps {
  className?: string;
}

/**
 * The brand mark: a bowerbird, neck bent down, beak at the arrangement of
 * twigs, berries and pebbles it is placing — the product's namesake in one
 * hairline gesture. Used as the header/footer colophon, the auth-card
 * stamp, and (as a bolder adaptation) the app icons.
 */
export function BowerbirdMark({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* the arrangement: a twig arc with berries and pebbles */}
      <path d="M6 56Q15 50 26 54" />
      <circle cx="10" cy="50" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="16" cy="48" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="22" cy="49.5" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="13" cy="56" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="20" cy="56.5" r="1.1" fill="currentColor" stroke="none" />
      {/* the bird: neck bent down, beak at the arrangement */}
      <path d="M45 33c-5 0-8.5 3.5-8.5 8s4 7.5 8.5 7.5c5 0 8.5-3.5 8.5-8 0-4-3.5-7.5-8.5-7.5Z" />
      <circle cx="37" cy="41" r="5" />
      <path d="M33 43.5 26.5 48.5 33 47" />
      <path d="M52 33.5C56.5 29 60 24 61.5 18.5" />
      <path d="M54 37c4.5-3.5 8-8.5 9.5-13.5" />
      <path d="M42 48.5 41 56" />
      <path d="M48 48.5 49 56" />
      <circle cx="35.8" cy="40" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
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

/**
 * A bird perched on a branch — the settled, watching moment. Companion to
 * the brand mark for "how introductions work" and calm empty states.
 */
export function PerchedBird({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* branch */}
      <path d="M4 40c10-4 22-7 40-10" />
      <path d="M30 33.5c3-2.5 6-3 8.5-2.5-1.5 2.5-4.5 4-8.5 2.5Z" />
      {/* bird */}
      <path d="M22 14c-5 0-8 3.5-8 8s3.5 7.5 8 7.5c5 0 8-3.5 8-8 0-4-3-7.5-8-7.5Z" />
      <circle cx="16.5" cy="11.5" r="4.5" />
      <path d="M12.5 12.5 7 15.5h5.5" />
      <path d="M28 24c4 2 7 5 8.5 9" />
      <path d="M19 29.5 18.5 36.5" />
      <path d="M24 29.5l.5 6.5" />
      <circle cx="15.5" cy="10.8" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * A pressed leaf — flat, quiet, botanical. For specimen framings and
 * section eyebrows in the field-notebook language.
 */
export function PressedLeaf({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M25 5c11 9 14 24 1 38C12 31 11 15 25 5Z" />
      <path d="M25 8c-1 12-1 23 1 32" />
      <path d="M24.6 15C21 13.5 18 11.5 16.5 9" />
      <path d="M24.8 23c-3.8-1.5-7.3-4-9-7" />
      <path d="M25.2 31c-3.2-1-6.2-3-7.8-5.5" />
      <path d="M25 17c3-2 5.5-4.2 6.8-6.6" />
      <path d="M25.2 25c3.2-1.8 5.8-4.2 7.2-6.8" />
      <path d="M25.6 33c2.8-1.4 5-3.4 6.2-5.6" />
    </svg>
  );
}

/**
 * A twig divider: a horizontal branch with two leaves and two berries —
 * the section break between a day's pages, drawn once and reused.
 */
export function TwigDivider({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 160 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M4 11c32-6 68 2 100-3 22-3.5 40-1 52 2" />
      <path d="M40 8c2-4.2 6-5.8 9.5-5-1.5 3.4-5.3 5.6-9.5 5Z" />
      <path d="M92 10c2 4.2 6 5.8 9.5 5-1.5-3.4-5.3-5.6-9.5-5Z" />
      <circle cx="66" cy="7.4" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="122" cy="6.4" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * A skeleton key — the invitation moment: access granted, once, quietly.
 * Used on the invite card, never as a generic decoration.
 */
export function Key({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="10" cy="12" r="6.5" />
      <circle cx="10" cy="12" r="2.4" />
      <path d="M16.5 12H40" />
      <path d="M33 12v6.5" />
      <path d="M38.5 12v5" />
      <path d="M30.5 18.5h5" />
      <path d="M36 17h5" />
    </svg>
  );
}

/**
 * A sealed letter: envelope with a wax seal — the correspondence language
 * of the auth flows and the letter-style conversations.
 */
export function SealedLetter({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M7 13h34v26H7Z" />
      <path d="M7 13l17 14 17-14" />
      <circle cx="24" cy="29" r="5.5" />
      <circle cx="24" cy="29" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * A folded note with a few written lines — the composer and the "write a
 * note" moments of the letter-style conversations.
 */
export function FoldedNote({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M11 5h18l9 9v29H11Z" />
      <path d="M29 5v9h9" />
      <path d="M16 22h17" />
      <path d="M16 28h17" />
      <path d="M16 34h11" />
    </svg>
  );
}

/**
 * A closed notebook with spine stitches and an elastic band — the
 * "closing the notebook" end-of-day state and the archive's quiet framing.
 */
export function NotebookVignette({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M13 6h22a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3H13Z" />
      <path d="M18 6v36" />
      <path d="M13 12h5M13 18h5M13 24h5M13 30h5M13 36h5" />
      <path d="M31 6v36" />
    </svg>
  );
}

/**
 * A postmark: the circular cancellation stamp with its wavy killer lines —
 * the auth letter card's "sent through the mail" mark (HANDOFF §5B). The
 * leaf inside keeps it botanical; no text baked in (no fabricated dates).
 */
export function Postmark({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="24" cy="24" r="20" />
      <circle cx="24" cy="24" r="15.5" />
      {/* a pressed leaf inside the stamp */}
      <path d="M24 15c-3.6 2.8-5.5 6-5.5 9.6 0 3.8 2.2 6.6 5.5 8 3.3-1.4 5.5-4.2 5.5-8 0-3.6-1.9-6.8-5.5-9.6Z" />
      <path d="M24 17.5v13" />
      {/* the killer lines */}
      <path d="M47 15c4 2.2 8 2.2 12 0" />
      <path d="M47 24c4 2.2 8 2.2 12 0" />
      <path d="M47 33c4 2.2 8 2.2 12 0" />
    </svg>
  );
}

/**
 * A wax seal with a check at its centre — the confirmation moment: the
 * letter is sealed and on its way (HANDOFF §5B, check-email). The beaded
 * rim reads as melted wax; the check is its only "state".
 */
export function WaxSeal({ className = "" }: MotifProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="24" cy="24" r="15" />
      <circle cx="24" cy="24" r="11" />
      <path d="M19.5 24.5l3.2 3.2 6.3-7.4" />
      {/* the melted bead rim */}
      <circle cx="24" cy="6.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="36.6" cy="11.4" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="41.5" cy="24" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="36.6" cy="36.6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="24" cy="41.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="11.4" cy="36.6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="6.5" cy="24" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="11.4" cy="11.4" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}