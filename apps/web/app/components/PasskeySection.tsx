import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "~/lib/api";
import { registrationToPayload, toCreationOptions } from "~/lib/webauthn";

import { Button } from "~/components/ui/Button";

/**
 * Passkey management (optional add-on — magic link stays primary, spec
 * §4/architecture §8). Lists the member's credentials (id + timestamps
 * only — no device metrics), runs the WebAuthn registration ceremony
 * through the browser, and removes credentials on request.
 */
export function PasskeySection() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const listQuery = useQuery({ queryKey: ["passkeys"], queryFn: api.listPasskeys });

  const registerMutation = useMutation({
    mutationFn: async (): Promise<void> => {
      const { challengeId, options } = await api.passkeyRegisterOptions();
      const credential = await navigator.credentials.create({
        publicKey: toCreationOptions(options),
      });
      if (credential === null || !(credential instanceof PublicKeyCredential)) {
        throw new Error("The authenticator did not return a credential");
      }
      await api.passkeyRegisterVerify(challengeId, registrationToPayload(credential));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["passkeys"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.passkeyDelete(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["passkeys"] });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    },
  });

  const passkeys = listQuery.data?.passkeys ?? [];

  return (
    <section
      className="flex flex-col gap-4 border-t border-rule pt-6"
      aria-labelledby="passkeys-heading"
    >
      <div>
        <h2 id="passkeys-heading" className="font-serif text-h2 text-ink">
          {t("account.passkeysTitle")}
        </h2>
        <p className="mt-1 text-small text-ink-muted">{t("account.passkeysBody")}</p>
      </div>

      {listQuery.isPending ? (
        <p className="text-small text-ink-muted">{t("account.loading")}</p>
      ) : passkeys.length === 0 ? (
        <p className="text-small text-ink-muted">{t("account.passkeysEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              className="flex items-center justify-between gap-4 rounded-card border border-rule bg-surface px-3 py-2 text-small"
            >
              <span className="font-mono text-xs text-ink-muted">{passkey.id.slice(0, 8)}…</span>
              <span className="flex items-center gap-3">
                <span className="text-ink-muted">
                  {t("account.passkeyAddedOn", {
                    date: new Date(passkey.createdAt).toLocaleDateString(i18n.language),
                  })}
                </span>
                <Button
                  variant="quiet"
                  className="text-xs"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(passkey.id)}
                >
                  {t("account.removePasskey")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {registerMutation.isError || deleteMutation.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {deleteMutation.isError ? t("account.removePasskeyError") : t("account.passkeyError")}
        </p>
      ) : null}

      <div>
        <Button
          variant="secondary"
          disabled={registerMutation.isPending}
          onClick={() => registerMutation.mutate()}
        >
          {registerMutation.isPending ? t("account.addPasskeyPending") : t("account.addPasskey")}
        </Button>
      </div>
    </section>
  );
}

export default PasskeySection;
