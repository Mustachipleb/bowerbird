import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { InviteCreateResponse } from "@bowerbird/contracts";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { Key } from "~/components/ui/motifs";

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
 * The created code is rendered as a physical invitation (character pass
 * P6-6, HANDOFF §5B): the Key motif marks the moment, the code sits on a
 * perforated tear-off strip, and two copy controls serve it — the code
 * alone, or a localized copy-as-text invitation to paste anywhere. The QR
 * idea was dropped for this pass (dependency-free requirement + no human
 * available for approval — see TODO.md P6-6); no external QR service ever.
 *
 * No counts of "invites sent/accepted", no ranking, no progress bars —
 * nothing here can feed a gamification loop.
 */
export function InviteSection() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const balanceQuery = useQuery({ queryKey: ["invite-balance"], queryFn: api.getInviteBalance });

  const createMutation = useMutation({
    mutationFn: () => api.createInvite(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invite-balance"] });
    },
  });

  const balance = balanceQuery.data;
  const created = createMutation.data;

  async function copyText(text: string, setFlag: (value: boolean) => void): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2000);
    } catch {
      // Clipboard unavailable (permissions, insecure context) — the text
      // stays visible for manual selection; nothing else to do.
    }
  }

  function inviteText(created: InviteCreateResponse): string {
    return t("account.inviteText", {
      code: formatCode(created.code),
      date: new Date(created.expiresAt).toLocaleDateString(i18n.language),
    });
  }

  return (
    <section
      className="flex flex-col gap-4 border-t border-rule pt-6"
      aria-labelledby="invites-heading"
    >
      <div>
        <h2 id="invites-heading" className="font-serif text-h2 text-ink">
          {t("account.invitesTitle")}
        </h2>
        <p className="mt-1 text-small text-ink-muted">{t("account.invitesBody")}</p>
      </div>

      {balanceQuery.isPending ? (
        <p className="text-small text-ink-muted">{t("account.loading")}</p>
      ) : balance !== undefined ? (
        <div className="rounded-card border border-rule bg-surface p-4">
          {balance.paused ? (
            <p className="text-small text-ink">{t("account.invitesPaused")}</p>
          ) : (
            <p className="text-ink">
              {t("account.invitesAvailable", {
                available: balance.available,
                cap: balance.cap,
              })}
            </p>
          )}
          <p className="mt-1 text-small text-ink-muted">
            {t("account.invitesReplenish", { perMonth: balance.perMonth })}
          </p>
        </div>
      ) : null}

      {createMutation.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : null}

      {created !== undefined ? (
        /* The invitation card (P6-6): a tinted specimen card — the Key
           marks the moment, and the code sits under a perforated
           tear-off strip like the stub of a physical invitation. Shown
           once; single-use and expiring behaviour is untouched. */
        <div className="specimen-card rounded-card bg-clay-soft p-5">
          <p className="flex items-center gap-2.5 font-medium text-ink">
            <Key className="h-6 w-11 shrink-0 text-clay" />
            {t("account.inviteCreated")}
          </p>
          <p className="mt-3 border-t border-dashed border-clay/40 pt-3 font-mono text-h3 tracking-widest text-clay select-all">
            {formatCode(created.code)}
          </p>
          <p className="mt-1 text-small text-ink">
            {t("account.inviteExpires", {
              date: new Date(created.expiresAt).toLocaleDateString(i18n.language),
            })}
          </p>
          {/* Two ways to hand the invitation over: the code alone, or the
              localized copy-as-text version (P6-6). */}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => void copyText(formatCode(created.code), setCopiedCode)}
            >
              {copiedCode ? t("account.inviteCopied") : t("account.inviteCopy")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void copyText(inviteText(created), setCopiedText)}
            >
              {copiedText ? t("account.inviteCopiedAll") : t("account.inviteCopyAll")}
            </Button>
          </div>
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
