import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

/**
 * Hand-rolled form primitives (M1 decision: no UI kit). Label + control +
 * optional hint/error; errors get `role="alert"` for screen readers and
 * `aria-invalid`/`aria-describedby` wiring on the control.
 */

const controlClass =
  "w-full rounded-md border bg-white px-3 py-2 text-base text-stone-900 " +
  "placeholder:text-stone-400 focus:outline-none focus:ring-1 " +
  "disabled:cursor-not-allowed disabled:bg-stone-100";

function controlBorder(error: string | undefined): string {
  return error
    ? "border-red-700 focus:border-red-700 focus:ring-red-700"
    : "border-stone-300 focus:border-emerald-800 focus:ring-emerald-800";
}

export interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, hint, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-stone-700">
        {label}
      </label>
      {children}
      {error !== undefined ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : hint !== undefined ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-stone-500">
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
      <label htmlFor={id} className="flex items-start gap-3 text-sm text-stone-700">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={error !== undefined ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-4 rounded border-stone-300 accent-emerald-800"
        />
        <span>{label}</span>
      </label>
      {error !== undefined ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
