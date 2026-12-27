import type { HTMLAttributes } from "react";

/**
 * Prose (docs/design.md §3.4/§5): the reading layout for public rich text
 * (funding, safety, guidelines, transparency). Caps the measure at ~65ch,
 * sets editorial spacing, and keeps links quiet-but-obvious (underline +
 * offset, clay on hover). No component styling inside — plain elements.
 */

export function Prose({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`max-w-prose text-body text-ink [&_a]:text-clay [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-clay-hover ${className}`.trim()}
      {...props}
    />
  );
}

export default Prose;