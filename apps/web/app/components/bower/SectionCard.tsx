import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { UseMutationResult } from "@tanstack/react-query";
import { ApiError } from "~/lib/api";
import { validationFieldError } from "~/lib/field-errors";
import type { Profile, ProfileUpdate } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";
import { CheckMark } from "~/components/ui/CheckMark";

/**
 * One card per bower section (spec §4.1: built up in sections over weeks).
 * Owns the shared save button + inline Saved/error feedback — the Saved
 * state is an olive check that simply appears with the mutation (design.md
 * §5: "no toasts"); sections own their controls and build the section-wise
 * patch themselves.
 *
 * `id` anchors the card from the desktop section index (docs/design.md §5).
 */
export interface SectionCardProps {
  title: string;
  intro?: string;
  mutation: UseMutationResult<Profile, ApiError, ProfileUpdate>;
  onSave: () => void;
  disabled?: boolean;
  /** Anchor id for the section index / deep links. */
  id?: string;
  children: ReactNode;
}

export function SectionCard({ title, intro, mutation, onSave, disabled, id, children }: SectionCardProps) {
  const { t } = useTranslation();
  const error = mutation.error;
  // Field-level validation errors render under their controls; anything else
  // (network, 5xx) gets the generic banner — same split as the M1 forms.
  const showGenericError = error instanceof ApiError && !error.isValidation;

  return (
    <section
      id={id}
      className="specimen-card flex flex-col gap-4 rounded-card p-5"
    >
      <header>
        <h2 className="font-serif text-h2 text-ink">{title}</h2>
        {intro !== undefined ? <p className="mt-1 text-small text-ink-muted">{intro}</p> : null}
      </header>
      {children}
      <footer className="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
        <Button type="button" onClick={onSave} disabled={mutation.isPending || disabled === true}>
          {mutation.isPending ? t("bower.saving") : t("bower.save")}
        </Button>
        {mutation.isSuccess && !mutation.isPending ? (
          <span role="status" className="inline-flex items-center gap-1.5 text-small font-medium text-olive">
            <CheckMark className="h-4 w-4 shrink-0 text-olive" />
            {t("bower.saved")}
          </span>
        ) : null}
        {showGenericError ? (
          <p role="alert" className="text-small text-oxblood">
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