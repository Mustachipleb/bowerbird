import type { HTMLAttributes, ReactNode } from "react";

/**
 * Card primitives (docs/design.md §3.4): surface panel with a hairline
 * `rule` border and 6px radius. No elevation by default — the one soft
 * warm shadow (`shadow-float`) is reserved for floating/dialog surfaces.
 */

export function Card({ className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={`rounded-card border border-rule bg-surface p-5 ${className}`.trim()}
      {...props}
    />
  );
}

export interface CardHeaderProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Rendered as the card's heading element (pass `as` to change). */
  title: ReactNode;
  as?: "h2" | "h3";
}

export function CardHeader({ title, as: Heading = "h3", className = "", ...props }: CardHeaderProps) {
  return (
    <div className={`flex flex-col gap-1 ${className}`.trim()} {...props}>
      <Heading className="font-serif text-h3 text-ink">{title}</Heading>
    </div>
  );
}

export default Card;