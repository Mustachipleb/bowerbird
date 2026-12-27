import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Chip (docs/design.md §3.4): the pill shape is reserved for
 * removable/selectable filters. The selected state is never colour-only —
 * olive-soft background + olive border **plus a checkmark icon** and
 * `aria-pressed` (design.md §3.1/§6).
 */

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  children: ReactNode;
}

export function Chip({ selected = false, className = "", children, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={
        selected
          ? `inline-flex min-h-11 items-center gap-2 rounded-full border border-olive bg-olive-soft px-4 text-small font-medium text-ink ${className}`.trim()
          : `inline-flex min-h-11 items-center gap-2 rounded-full border border-rule bg-surface px-4 text-small text-ink hover:border-olive ${className}`.trim()
      }
      {...props}
    >
      {selected ? (
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-4 shrink-0 text-olive"
        >
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      ) : null}
      {children}
    </button>
  );
}

export default Chip;