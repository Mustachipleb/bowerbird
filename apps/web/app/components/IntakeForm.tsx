import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";

import { api, ApiError } from "~/lib/api";
import { validationFieldError } from "~/lib/field-errors";
import type { IntakeGender, Locale } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";
import { CheckboxField, Field, SelectInput, TextInput } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";

/**
 * Curated interest form (spec §3.1): people without an invite can say
 * they're interested. No queue position, no waitlist number — the response
 * is a bare {accepted:true} and so is this page's success state.
 *
 * Gender presets mirror the contract's enum; free text/pronouns/orientation
 * arrive with the M2 onboarding questionnaire, not here.
 */

const GENDERS: IntakeGender[] = ["woman", "man", "nonbinary", "undisclosed"];

export function IntakeForm({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [gender, setGender] = useState<IntakeGender | "">("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      api.submitIntake({
        email: email.trim(),
        locale,
        city: city.trim(),
        gender: gender as IntakeGender,
        // The actual checkbox state, not a hardcoded true (audit P0-9): the
        // server only accepts true, so a submission that slips past the
        // disabled-submit guard fails validation honestly instead of
        // claiming an attestation the user never gave.
        ageConfirmed,
      }),
  });

  if (mutation.isSuccess) {
    return (
      <Notice variant="success" role="status">
        <p className="font-medium text-ink">{t("intake.successTitle")}</p>
        <p className="mt-1 text-small text-ink">{t("intake.successBody")}</p>
      </Notice>
    );
  }

  const fieldError = (field: string): string | undefined =>
    validationFieldError(mutation.error, field);

  const genericError =
    mutation.error instanceof ApiError && !mutation.error.isValidation
      ? t("errors.generic")
      : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    // Native validation (required/type/minLength) catches the obvious cases
    // client-side; the server re-validates everything via the shared Zod
    // schemas, so nothing here is load-bearing.
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field label={t("fields.email")} htmlFor="intake-email" error={fieldError("email")}>
        <TextInput
          id="intake-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={fieldError("email")}
          disabled={mutation.isPending}
        />
      </Field>

      <Field label={t("fields.city")} htmlFor="intake-city" error={fieldError("city")}>
        <TextInput
          id="intake-city"
          autoComplete="address-level2"
          required
          minLength={2}
          maxLength={80}
          value={city}
          onChange={(event) => setCity(event.target.value)}
          error={fieldError("city")}
          disabled={mutation.isPending}
        />
      </Field>

      <Field label={t("fields.gender")} htmlFor="intake-gender" error={fieldError("gender")}>
        <SelectInput
          id="intake-gender"
          required
          value={gender}
          onChange={(event) => setGender(event.target.value as IntakeGender)}
          error={fieldError("gender")}
          disabled={mutation.isPending}
        >
          <option value="" disabled>
            {t("intake.genderPlaceholder")}
          </option>
          {GENDERS.map((option) => (
            <option key={option} value={option}>
              {t(`intake.gender.${option}`)}
            </option>
          ))}
        </SelectInput>
      </Field>

      <CheckboxField
        id="intake-age"
        label={t("intake.age")}
        checked={ageConfirmed}
        onChange={setAgeConfirmed}
        error={fieldError("ageConfirmed")}
        disabled={mutation.isPending}
      />

      {genericError !== undefined ? (
        <p role="alert" className="text-small text-oxblood">
          {genericError}
        </p>
      ) : null}

      <Button type="submit" disabled={mutation.isPending || !ageConfirmed}>
        {mutation.isPending ? t("intake.submitting") : t("intake.submit")}
      </Button>
    </form>
  );
}

export default IntakeForm;
