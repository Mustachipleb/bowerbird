import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";

/** Group a 16-char code in fours for humans: ABCDEF0123456789 → ABCD-EF01-2345-6789. */
function formatCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, "$1-");
}

/**
 * The member's invite budget (spec §3.1): 2 invites per month banked to a
 * cap of 5, replenished by time and standing only. The page shows the
 * balance, creates single-use codes, and displays a freshly created code
 * once — codes are single-use secrets and there is no public list.
 *
 * No counts of "invites sent/accepted", no ranking, no progress bars —
 * nothing here can feed a gamification loop.
 */
export function InviteSection() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const balanceQuery = useQuery({ queryKey: ["invite-balance"], queryFn: api.getInviteBalance });

  const createMutation = useMutation({
    mutationFn: () => api.createInvite(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invite-balance"] });
    },
  });

  const balance = balanceQuery.data;
  const created = createMutation.data;

  async function copyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (permissions, insecure context) — the code
      // stays visible for manual selection; nothing else to do.
    }
  }

  return (
    <section
      className="flex flex-col gap-4 border-t border-stone-200 pt-6"
      aria-labelledby="invites-heading"
    >
      <div>
        <h2 id="invites-heading" className="text-xl font-semibold">
          {t("account.invitesTitle")}
        </h2>
        <p className="mt-1 text-sm text-stone-600">{t("account.invitesBody")}</p>
      </div>

      {balanceQuery.isPending ? (
        <p className="text-sm text-stone-500">{t("account.loading")}</p>
      ) : balance !== undefined ? (
        <div className="rounded-md border border-stone-200 bg-white p-4">
          {balance.paused ? (
            <p className="text-sm text-stone-700">{t("account.invitesPaused")}</p>
          ) : (
            <p className="text-stone-700">
              {t("account.invitesAvailable", {
                available: balance.available,
                cap: balance.cap,
              })}
            </p>
          )}
          <p className="mt-1 text-xs text-stone-500">
            {t("account.invitesReplenish", { perMonth: balance.perMonth })}
          </p>
        </div>
      ) : null}

      {createMutation.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : null}

      {created !== undefined ? (
        <div className="rounded-md border border-emerald-800 bg-emerald-50 p-4">
          <p className="font-medium text-emerald-900">{t("account.inviteCreated")}</p>
          <p className="mt-2 font-mono text-lg tracking-widest text-emerald-950 select-all">
            {formatCode(created.code)}
          </p>
          <p className="mt-1 text-sm text-emerald-900">
            {t("account.inviteExpires", {
              date: new Date(created.expiresAt).toLocaleDateString(i18n.language),
            })}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => void copyCode(created.code)}>
            {copied ? t("account.inviteCopied") : t("account.inviteCopy")}
          </Button>
        </div>
      ) : (
        <div>
          <Button
            disabled={
              createMutation.isPending || balance?.available === 0 || balance?.paused === true
            }
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending ? t("account.creating") : t("account.createInvite")}
          </Button>
        </div>
      )}
    </section>
  );
}

export default InviteSection;
