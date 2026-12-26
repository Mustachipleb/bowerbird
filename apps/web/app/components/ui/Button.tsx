import type { ButtonHTMLAttributes } from "react";

/**
 * Hand-rolled button (M1 decision: no UI kit — Tailwind only, architecture
 * §0.6). Variants follow the M0 palette: emerald primary, stone neutrals.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost";

const base =
  "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium " +
  "transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 " +
  "focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-emerald-800 text-white hover:bg-emerald-900",
  secondary: "border border-emerald-800 text-emerald-900 hover:bg-emerald-50",
  ghost: "text-emerald-900 underline underline-offset-4 hover:text-emerald-700",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return <button className={`${base} ${variants[variant]} ${className}`.trim()} {...props} />;
}

export default Button;
