import type { ButtonHTMLAttributes } from "react";

/**
 * Hand-rolled button (M1 decision: no UI kit — Tailwind only, architecture
 * §0.6; restyled per docs/design.md §3.4).
 *
 * Variants: `primary` (clay), `secondary` (bordered clay on surface),
 * `quiet` (underline/text), `destructive` (oxblood — always with an
 * explicit text label; confirmation dialogs live at the call sites).
 * `ghost` is a deprecated alias of `quiet` kept so existing call sites
 * compile unchanged.
 *
 * Sizes sm/md/lg all keep a ≥44px touch target (WCAG 2.2 AA intent +
 * design.md §3.4). The global `:focus-visible` outline in app.css provides
 * the focus ring (`--color-focus`); no per-button focus classes.
 */

export type ButtonVariant = "primary" | "secondary" | "quiet" | "destructive" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-field px-4 min-h-11 " +
  "text-body font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-clay text-white hover:bg-clay-hover",
  secondary: "border border-clay bg-surface text-clay hover:bg-clay-soft",
  quiet: "text-clay underline underline-offset-4 hover:text-clay-hover",
  destructive: "bg-oxblood text-white hover:bg-oxblood-hover",
  // Deprecated alias of `quiet` (kept for existing call sites).
  ghost: "text-clay underline underline-offset-4 hover:text-clay-hover",
};

const sizes: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3 text-small",
  md: "min-h-11 px-4 text-body",
  lg: "min-h-12 px-5 text-body",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`.trim()} {...props} />
  );
}

export default Button;