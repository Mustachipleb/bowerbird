import type { Language } from "@bowerbird/contracts";

/**
 * The private bower glyph (character pass P6-4, HANDOFF §5B): a
 * deterministic decorative emblem drawn from a member's own declared
 * values and spoken languages — one botanical element per declared
 * item, arranged as a ring around a single centre point.
 *
 * Rules (HANDOFF §5B):
 * - declared items only: one element per declared value/language, no
 *   empty slots, no "X of Y" framing — the zero-completion-metric rule
 *   holds, and nothing declared draws nothing;
 * - deterministic: the same declaration always draws the same glyph — an
 *   FNV-1a hash picks each element's variant and tilt (no randomness, no
 *   clock, no behaviour). The declaration set is sorted first, so the
 *   glyph never depends on declaration order;
 * - personal only: rendered on the member's own bower page — never in
 *   CandidateFacts or any surface another member can see; never compared,
 *   shared or scored;
 * - decorative: `aria-hidden` + `focusable="false"`, `currentColor`
 *   only, inline SVG (the motif family's rules, docs/design.md §3.4).
 */

const CENTER = 48;
const RING_RADIUS = 34;

/** FNV-1a (32-bit): stable across runs, unlike Math.random or Date. */
function hashSlug(slug: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < slug.length; index += 1) {
    hash ^= slug.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/* The six botanical variants — the family's shapes, simplified to the
 * scale of a ring element (~12 units tall, drawn around the origin). */
function SprigElement() {
  return (
    <>
      <path d="M0 6V-6" />
      <path d="M0 -1.5C-2.8 -1.7-4.3 -3 -4.8 -5C-2.3 -5.2-0.4 -3.9 0 -1.5Z" />
      <path d="M0 -1.5C2.8 -1.7 4.3 -3 4.8 -5C2.3 -5.2 0.4 -3.9 0 -1.5Z" />
    </>
  );
}

function PressedLeafElement() {
  return (
    <>
      <path d="M0 -6C3.4 -2.8 4.4 1 0 6C-4.4 1-3.4 -2.8 0 -6Z" />
      <path d="M0 -4V4" />
    </>
  );
}

function BerriesElement() {
  return (
    <>
      <circle cx="0" cy="-3" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="-2.7" cy="1.6" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="2.7" cy="1.6" r="1.7" fill="currentColor" stroke="none" />
    </>
  );
}

function TwigElement() {
  return (
    <>
      <path d="M-5 4.5C-2 1 1.5 -1.5 5 -4.5" />
      <path d="M1.2 -1.2C2.4 -3.2 4.3 -4 5.8 -3.7C5.2 -1.9 3.4 -0.7 1.2 -1.2Z" />
    </>
  );
}

function LeafElement() {
  return <path d="M0 -6C2.7 -2.6 2.7 2.6 0 6C-2.7 2.6-2.7 -2.6 0 -6Z" />;
}

function SeedPodElement() {
  return (
    <>
      <path d="M0 -4.5C2.4 -4.5 3.6 -1.6 3.6 0.8C3.6 3 2.1 4.5 0 4.5C-2.1 4.5-3.6 3-3.6 0.8C-3.6 -1.6-2.4 -4.5 0 -4.5Z" />
      <path d="M0 -2.5V3" />
    </>
  );
}

const VARIANTS = [
  SprigElement,
  PressedLeafElement,
  BerriesElement,
  TwigElement,
  LeafElement,
  SeedPodElement,
] as const;

export interface BowerGlyphProps {
  /** Declared questionnaire values (slug ids); nothing rendered when empty. */
  values?: readonly string[];
  /** Declared spoken languages; nothing rendered when empty. */
  languages?: readonly Language[];
  className?: string;
}

export function BowerGlyph({ values = [], languages = [], className = "" }: BowerGlyphProps) {
  // Sorted: the glyph is a function of the declaration SET, never of the
  // order things were declared in.
  const items = [...values, ...languages].sort();
  if (items.length === 0) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 96 96"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {items.map((slug, index) => {
        const hash = hashSlug(slug);
        const angle = (index / items.length) * 2 * Math.PI - Math.PI / 2;
        const x = Number((CENTER + RING_RADIUS * Math.cos(angle)).toFixed(2));
        const y = Number((CENTER + RING_RADIUS * Math.sin(angle)).toFixed(2));
        const tilt = ((hash >>> 8) % 36) - 18;
        // The index is always in range; the fallback just satisfies the
        // indexed-access typing (and keeps the render total).
        const Element = VARIANTS[hash % VARIANTS.length] ?? SprigElement;
        return (
          <g key={slug} transform={`translate(${x} ${y}) rotate(${tilt})`}>
            <Element />
          </g>
        );
      })}
      {/* the single centre point — the cabinet's one fixed spot */}
      <circle cx={CENTER} cy={CENTER} r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default BowerGlyph;