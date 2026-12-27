import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BowerGlyph } from "~/components/bower/BowerGlyph";

/**
 * The private bower glyph (character pass P6-4, HANDOFF §5B): deterministic
 * (same declaration → same drawing), order-independent (a function of the
 * declaration set), one element per declared item (no empty slots, no
 * "X of Y"), nothing drawn when nothing is declared, and strictly
 * decorative. The determinism tests are the point of the task: the glyph
 * must never depend on randomness, a clock or declaration order.
 */
describe("BowerGlyph (private, deterministic — P6-4)", () => {
  const values = ["honesty", "kindness", "curiosity"];
  const languages = ["nl", "fr"] as const;

  it("draws one element per declared item — no empty slots", () => {
    const { container } = render(<BowerGlyph values={values} languages={languages} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    // One <g> per declared item; the centre point is a plain circle.
    expect(svg!.querySelectorAll("g")).toHaveLength(values.length + languages.length);
  });

  it("is deterministic: the same declaration draws the same glyph", () => {
    const first = render(<BowerGlyph values={values} languages={languages} />);
    const second = render(<BowerGlyph values={values} languages={languages} />);
    expect(first.container.innerHTML).toBe(second.container.innerHTML);
  });

  it("does not depend on declaration order", () => {
    const shuffled = render(
      <BowerGlyph values={["kindness", "curiosity", "honesty"]} languages={["fr", "nl"]} />,
    );
    const ordered = render(<BowerGlyph values={values} languages={languages} />);
    expect(shuffled.container.innerHTML).toBe(ordered.container.innerHTML);
  });

  it("draws a different glyph for a different declaration", () => {
    const honesty = render(<BowerGlyph values={["honesty"]} />);
    const loyalty = render(<BowerGlyph values={["loyalty"]} />);
    expect(honesty.container.innerHTML).not.toBe(loyalty.container.innerHTML);
  });

  it("draws nothing when nothing is declared", () => {
    const { container } = render(<BowerGlyph values={[]} languages={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("is decorative: aria-hidden, focusable=false, currentColor only, no text", () => {
    const { container } = render(<BowerGlyph values={values} languages={languages} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    expect(svg!.getAttribute("focusable")).toBe("false");
    expect(svg!.querySelector("text, tspan")).toBeNull();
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
  });
});