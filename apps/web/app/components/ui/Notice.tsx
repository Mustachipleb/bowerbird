import type { ReactNode } from "react";

/**
 * Notice (docs/design.md §3.4): a quiet, tinted banner for status and
 * promises. Each variant carries a decorative icon (never the sole signal —
 * the text says everything), and tint backgrounds pair with ink text for
 * contrast (design.md §3.1).
 *
 * - `info`    — clay-soft tint (promises, context);
 * - `success` — olive-soft tint (saved/confirmed states);
 * - `warning` — ochre-soft tint (attention, without alarm).
 */

export type NoticeVariant = "info" | "success" | "warning";

const variantClass: Record<NoticeVariant, string> = {
  info: "border-clay/30 bg-clay-soft text-ink",
  success: "border-olive/30 bg-olive-soft text-ink",
  warning: "border-ochre/30 bg-ochre-soft text-ink",
};

const iconClass: Record<NoticeVariant, string> = {
  info: "text-clay",
  success: "text-olive",
  warning: "text-ochre",
};

function NoticeIcon({ variant, className }: { variant: NoticeVariant; className: string }) {
  const common = {
    "aria-hidden": true as const,
    focusable: "false" as const,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
  };
  if (variant === "success") {
    return (
      <svg {...common}>
        <circle cx="10" cy="10" r="7.25" />
        <path d="m6.75 10.25 2.25 2.25 4.25-4.75" />
      </svg>
    );
  }
  if (variant === "warning") {
    return (
      <svg {...common}>
        <path d="M10 3.5 17 16H3l7-12.5Z" />
        <path d="M10 8.5v3" />
        <path d="M10 13.75h.01" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 9.5v4" />
      <path d="M10 6.75h.01" />
    </svg>
  );
}

export interface NoticeProps {
  variant?: NoticeVariant;
  children: ReactNode;
  className?: string;
  /** Omit for plain content; `status`/`alert` for live-region announcements. */
  role?: "status" | "alert";
  "aria-labelledby"?: string;
}

export function Notice({ variant = "info", children, className = "", role, ...aria }: NoticeProps) {
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-card border p-4 text-body ${variantClass[variant]} ${className}`.trim()}
      {...aria}
    >
      <NoticeIcon variant={variant} className={`mt-0.5 size-5 shrink-0 ${iconClass[variant]}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default Notice;