import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { UseMutationResult } from "@tanstack/react-query";
import { ApiError } from "~/lib/api";
import { validationFieldError } from "~/lib/field-errors";
import type { Profile, ProfileUpdate } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";

/**
 * One card per bower section (spec §4.1: built up in sections over weeks).
 * Owns the shared save button + Saved/error feedback; sections own their
 * controls and build the section-wise patch themselves.
 */
export interface SectionCardProps {
  title: string;
  intro?: string;
  mutation: UseMutationResult<Profile, ApiError, ProfileUpdate>;
  onSave: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export function SectionCard({ title, intro, mutation, onSave, disabled, children }: SectionCardProps) {
  const { t } = useTranslation();
  const error = mutation.error;
  // Field-level validation errors render under their controls; anything else
  // (network, 5xx) gets the generic banner — same split as the M1 forms.
  const showGenericError = error instanceof ApiError && !error.isValidation;

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-stone-200 bg-white p-5">
      <header>
        <h2 className="text-xl font-semibold text-stone-900">{title}</h2>
        {intro !== undefined ? <p className="mt-1 text-sm text-stone-500">{intro}</p> : null}
      </header>
      {children}
      <footer className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4">
        <Button type="button" onClick={onSave} disabled={mutation.isPending || disabled === true}>
          {mutation.isPending ? t("bower.saving") : t("bower.save")}
        </Button>
        {mutation.isSuccess && !mutation.isPending ? (
          <span role="status" className="text-sm font-medium text-emerald-800">
            {t("bower.saved")}
          </span>
        ) : null}
        {showGenericError ? (
          <p role="alert" className="text-sm text-red-700">
            {t("bower.saveError")}
          </p>
        ) : null}
      </footer>
    </section>
  );
}

/**
 * First localized server-side field error for a control (validation
 * envelopes only). Server issues carry stable codes, never renderable text —
 * see `lib/field-errors`.
 */
export function fieldError(
  mutation: UseMutationResult<Profile, ApiError, ProfileUpdate>,
  field: string,
): string | undefined {
  return validationFieldError(mutation.error, field);
}

export default SectionCard;