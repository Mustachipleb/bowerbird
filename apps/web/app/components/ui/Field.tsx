import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

/**
 * Hand-rolled form primitives (M1 decision: no UI kit; restyled per
 * docs/design.md §3.4). Label + control + optional hint/error; errors get
 * `role="alert"` for screen readers and `aria-invalid`/`aria-describedby`
 * wiring on the control.
 *
 * Error signalling is never colour-only: oxblood border plus the visible
 * alert text. The focus ring comes from the global `:focus-visible`
 * outline (app.css, `--color-focus`).
 */

const controlClass =
  "w-full rounded-field border bg-surface px-3 py-2 text-body text-ink " +
  "placeholder:text-ink-muted transition-colors " +
  "disabled:cursor-not-allowed disabled:bg-panel disabled:text-ink-muted";

function controlBorder(error: string | undefined): string {
  return error ? "border-oxblood" : "border-rule focus:border-clay";
}

export interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  /** Extra classes on the <label> (e.g. `field-tag` — P6-4 specimen tags). */
  labelClassName?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, hint, labelClassName, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={htmlFor}
        className={`text-small font-medium text-ink ${labelClassName ?? ""}`.trim()}
      >
        {label}
      </label>
      {children}
      {error !== undefined ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-small text-oxblood">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p id={`${htmlFor}-hint`} className="text-small text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  error?: string;
}

export function TextInput({ id, error, className = "", ...props }: TextInputProps) {
  return (
    <input
      id={id}
      aria-invalid={error !== undefined}
      aria-describedby={error !== undefined ? `${id}-error` : undefined}
      className={`${controlClass} ${controlBorder(error)} ${className}`.trim()}
      {...props}
    />
  );
}

export interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  error?: string;
  children: ReactNode;
}

export function SelectInput({ id, error, className = "", children, ...props }: SelectInputProps) {
  return (
    <select
      id={id}
      aria-invalid={error !== undefined}
      aria-describedby={error !== undefined ? `${id}-error` : undefined}
      className={`${controlClass} ${controlBorder(error)} ${className}`.trim()}
      {...props}
    >
      {children}
    </select>
  );
}

export interface TextareaInputProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  error?: string;
}

export function TextareaInput({ id, error, className = "", ...props }: TextareaInputProps) {
  return (
    <textarea
      id={id}
      aria-invalid={error !== undefined}
      aria-describedby={error !== undefined ? `${id}-error` : undefined}
      className={`${controlClass} ${controlBorder(error)} ${className}`.trim()}
      {...props}
    />
  );
}

export interface CheckboxFieldProps {
  id: string;
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  disabled?: boolean;
}

export function CheckboxField({
  id,
  label,
  checked,
  onChange,
  error,
  disabled,
}: CheckboxFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-start gap-3 text-body text-ink">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={error !== undefined ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-1 size-4 rounded-field border-rule accent-clay"
        />
        <span>{label}</span>
      </label>
      {error !== undefined ? (
        <p id={`${id}-error`} role="alert" className="text-small text-oxblood">
          {error}
        </p>
      ) : null}
    </div>
  );
}