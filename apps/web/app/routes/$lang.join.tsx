import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { SessionResponse } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { api, ApiError } from "~/lib/api";
import { clearUserScopedQueries } from "~/lib/session";
import { validationFieldError } from "~/lib/field-errors";
import { assertionToPayload, toRequestOptions } from "~/lib/webauthn";

import { Button } from "~/components/ui/Button";
import { Field, TextInput } from "~/components/ui/Field";
import { AuthShell } from "~/components/shell/AuthShell";

/**
 * Sign in for existing members: request a magic link, or — for members who
 * added one — sign in with a passkey. The API answers identically whether or
 * not the address has an account (no enumeration), so this page always
 * proceeds to the check-email state, and passkey failures stay generic.
 */
export default function JoinPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  const [email, setEmail] = useState("");

  const mutation = useMutation({
    mutationFn: () => api.requestMagicLink({ email: email.trim(), locale }),
    onSuccess: () => navigate(`/${locale}/check-email`),
  });

  const passkeyMutation = useMutation({
    mutationFn: async (): Promise<SessionResponse> => {
      const normalized = email.trim();
      const { challengeId, options } = await api.passkeyLoginOptions(normalized);
      const credential = await navigator.credentials.get({
        publicKey: toRequestOptions(options),
      });
      if (credential === null || !(credential instanceof PublicKeyCredential)) {
        throw new Error("The authenticator did not return a credential");
      }
      return api.passkeyLoginVerify(normalized, challengeId, assertionToPayload(credential));
    },
    onSuccess: (session) => {
      // Identity change: whatever the cache holds belongs to the previous
      // member of this tab (if any) — drop it before publishing the new
      // session, so no cached profile/photos/passkeys can leak across
      // accounts (audit F5).
      clearUserScopedQueries(queryClient);
      // Same shared session state the magic-link flow ends up in.
      queryClient.setQueryData(["session"], session);
      navigate(`/${locale}`);
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  const fieldError = validationFieldError(mutation.error, "email");

  return (
    <AuthShell locale={locale}>
      <header className="flex flex-col gap-2">
        <h1 className="font-serif text-h1 text-balance text-ink">{t("join.title")}</h1>
        <p className="text-body text-pretty text-ink-muted">{t("join.body")}</p>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label={t("fields.email")} htmlFor="join-email" error={fieldError}>
          <TextInput
            id="join-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldError}
            disabled={mutation.isPending}
          />
        </Field>

        {mutation.error instanceof ApiError && !mutation.error.isValidation ? (
          <p role="alert" className="text-small text-oxblood">
            {t("errors.generic")}
          </p>
        ) : null}

        {passkeyMutation.isError ? (
          <p role="alert" className="text-small text-oxblood">
            {t("join.passkeyError")}
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? t("join.submitting") : t("join.submit")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={email.trim() === "" || passkeyMutation.isPending}
            onClick={() => passkeyMutation.mutate()}
          >
            {passkeyMutation.isPending ? t("join.submitting") : t("join.passkey")}
          </Button>
        </div>
      </form>

      <p className="text-small text-ink-muted">
        <Link to={`/${locale}/invite`} className="text-clay underline underline-offset-4 hover:text-clay-hover">
          {t("join.haveInvite")}
        </Link>
        {" · "}
        <Link to={`/${locale}`} className="text-clay underline underline-offset-4 hover:text-clay-hover">
          {t("invite.backHome")}
        </Link>
      </p>
    </AuthShell>
  );
}
