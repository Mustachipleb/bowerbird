import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation } from "@tanstack/react-query";

import type { InviteRedeemRequest } from "@bowerbird/contracts";

import { LOCALES, isSupportedLocale, type Locale } from "~/i18n/locales";
import { api, ApiError } from "~/lib/api";
import { validationFieldError } from "~/lib/field-errors";

import { Button } from "~/components/ui/Button";
import { CheckboxField, Field, SelectInput, TextInput } from "~/components/ui/Field";

/**
 * Invite redemption (spec §3.1): the invitee enters the code they were
 * given, their email, the language they want the app in, and attests 18+.
 *
 * No account exists yet — redemption issues a single-use magic link, and
 * the account is created when that link is consumed (the invite stays
 * bound to the inviter for trust & safety, never shown publicly).
 */
export default function InvitePage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const navigate = useNavigate();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [chosenLocale, setChosenLocale] = useState<Locale>(locale);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  const mutation = useMutation({
    mutationFn: () => {
      const body: InviteRedeemRequest = {
        code: code.trim(),
        email: email.trim(),
        locale: chosenLocale,
        // The actual checkbox state, not a hardcoded true (audit P0-9) —
        // the server only accepts true, so a submission that slips past
        // the disabled-submit guard is rejected honestly.
        ageConfirmed,
      };
      return api.redeemInvite(body);
    },
    onSuccess: () => {
      // The magic link will land the invitee in their chosen language.
      navigate(`/${chosenLocale}/check-email`);
    },
  });

  const fieldError = (field: string): string | undefined =>
    validationFieldError(mutation.error, field);

  // 404 invite_invalid: one generic message for unknown/expired/used codes —
  // the API deliberately does not distinguish them.
  const codeError =
    mutation.error instanceof ApiError && mutation.error.code === "invite_invalid"
      ? t("invite.codeInvalid")
      : fieldError("code");

  const genericError =
    mutation.error !== null &&
    !(
      mutation.error instanceof ApiError &&
      (mutation.error.isValidation || mutation.error.code === "invite_invalid")
    )
      ? t("errors.generic")
      : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("invite.title")}</h1>
        <p className="text-lg leading-relaxed text-pretty">{t("invite.body")}</p>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field
          label={t("fields.code")}
          htmlFor="invite-code"
          hint={t("invite.codeHint")}
          error={codeError}
        >
          <TextInput
            id="invite-code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            minLength={12}
            maxLength={32}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            error={codeError}
            disabled={mutation.isPending}
          />
        </Field>

        <Field label={t("fields.email")} htmlFor="invite-email" error={fieldError("email")}>
          <TextInput
            id="invite-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldError("email")}
            disabled={mutation.isPending}
          />
        </Field>

        <Field label={t("fields.locale")} htmlFor="invite-locale">
          <SelectInput
            id="invite-locale"
            value={chosenLocale}
            onChange={(event) => setChosenLocale(event.target.value as Locale)}
            disabled={mutation.isPending}
          >
            {LOCALES.map((option) => (
              <option key={option} value={option} lang={option}>
                {t(`locale.${option}`)}
              </option>
            ))}
          </SelectInput>
        </Field>

        <CheckboxField
          id="invite-age"
          label={t("invite.age")}
          checked={ageConfirmed}
          onChange={setAgeConfirmed}
          error={fieldError("ageConfirmed")}
          disabled={mutation.isPending}
        />

        {genericError !== undefined ? (
          <p role="alert" className="text-sm text-red-700">
            {genericError}
          </p>
        ) : null}

        <Button type="submit" disabled={mutation.isPending || !ageConfirmed}>
          {mutation.isPending ? t("invite.submitting") : t("invite.submit")}
        </Button>
      </form>

      <p className="text-sm text-stone-500">
        <Link to={`/${locale}`} className="underline underline-offset-4">
          {t("invite.backHome")}
        </Link>
      </p>
    </main>
  );
}
