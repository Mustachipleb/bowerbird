import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  BowerArc,
  BowerbirdMark,
  CollectedDots,
  FoldedNote,
  Key,
  NotebookVignette,
  PerchedBird,
  Postmark,
  PressedLeaf,
  SealedLetter,
  Sprig,
  TwigDivider,
  WaxSeal,
} from "~/components/ui/motifs";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
});

/**
 * The motif contract (docs/design.md §3.4, HANDOFF §5A shared rules): every
 * member of the family is decorative inline SVG — `aria-hidden`,
 * `focusable="false"`, colour from `currentColor` only (Dark Reader
 * friendliness), no text baked into the artwork, no external assets — and
 * the whole set stays small enough for the bundle budget.
 */
const ALL = [
  ["BowerbirdMark", BowerbirdMark],
  ["Sprig", Sprig],
  ["BowerArc", BowerArc],
  ["CollectedDots", CollectedDots],
  ["PerchedBird", PerchedBird],
  ["PressedLeaf", PressedLeaf],
  ["TwigDivider", TwigDivider],
  ["Key", Key],
  ["SealedLetter", SealedLetter],
  ["FoldedNote", FoldedNote],
  ["NotebookVignette", NotebookVignette],
  ["Postmark", Postmark],
  ["WaxSeal", WaxSeal],
] as const;

describe("motifs", () => {
  it.each(ALL)("%s renders as decorative currentColor SVG", (_name, Motif) => {
    const { container } = render(<Motif className="h-6 w-6" />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();

    // Decorative: never announced, never focusable.
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    expect(svg!.getAttribute("focusable")).toBe("false");

    // No text (or text containers) baked into the artwork.
    expect(svg!.querySelector("text, tspan")).toBeNull();

    // No external assets and no hard-coded colours: the only paint sources
    // are currentColor / none / inherited.
    expect(svg!.querySelector("image, use")).toBeNull();
    const paint = [
      svg!.getAttribute("stroke"),
      svg!.getAttribute("fill"),
      ...[...svg!.querySelectorAll("*")].flatMap((el) => [
        el.getAttribute("stroke"),
        el.getAttribute("fill"),
      ]),
    ].filter((value): value is string => value !== null);
    for (const value of paint) {
      expect(value).toMatch(/^(currentColor|none)$/);
    }

    // The className lands on the svg (sizing/colour hooks stay the caller's).
    expect(svg!.getAttribute("class")).toBe("h-6 w-6");
  });

  it("keeps the whole family inside the bundle budget", () => {
    // design.md §3.4: the motif set stays compact. The budget grew from
    // ~12KB to ~13KB in character pass P6-4 (Postmark + WaxSeal joined the
    // family for the auth correspondence moments) — still a hard ceiling
    // against sprawl.
    const source = readFileSync(join(__dirname, "..", "app", "components", "ui", "motifs.tsx"), "utf8");
    expect(source.length).toBeLessThan(13 * 1024);
  });
});