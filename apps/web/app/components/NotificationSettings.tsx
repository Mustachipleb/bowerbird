import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";

import { api } from "~/lib/api";
import { disablePush, enablePush, hasPushSubscription, pushSupported } from "~/lib/push";

/**
 * Notification preferences (M4, product decision 2026-12-26): opt-in,
 * default **off**. Two event types exist — "new match" and "new message" —
 * and the UI can only offer those two: there is no "someone liked you", no
 * reminder and no re-engagement toggle anywhere, because the product
 * deliberately has none. Every email says how to turn notifications off;
 * this card is that place.
 *
 * Web push (M6, TODO P4-2) follows the SAME two preferences — the push row
 * only appears when the browser supports it AND the server has VAPID
 * configured (fail-safe: no key, no toggle, no nagging). Turning it on
 * asks the browser for permission and stores this device's subscription;
 * the payloads the server sends are neutral (no content, no names).
 */
export function NotificationSettings() {
  const { t } = useTranslation();
  // Support is a pure environment check — false in dev/test browsers
  // without PushManager (the row then never renders, queries included).
  const pushAvailable = pushSupported();

  const query = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => api.getNotificationPreferences(),
  });

  // Only fetched when the browser could possibly use push.
  const pushKeyQuery = useQuery({
    queryKey: ["push-public-key"],
    queryFn: () => api.getPushPublicKey(),
    enabled: pushAvailable,
  });

  const mutation = useMutation({
    mutationFn: (patch: { newMatch?: boolean; newMessage?: boolean }) =>
      api.updateNotificationPreferences(patch),
    onSuccess: () => {
      void query.refetch();
    },
  });

  const prefs = query.data;
  // The push row needs a configured server (non-null key) — `null` means
  // the operator has not set VAPID up: push simply does not exist here.
  const pushConfigured = pushKeyQuery.data?.publicKey !== null && pushKeyQuery.data !== undefined;

  return (
    <section
      aria-labelledby="notifications-heading"
      className="rounded-lg border border-stone-200 p-4"
    >
      <h2 id="notifications-heading" className="font-medium">
        {t("notifications.title")}
      </h2>
      <p className="mt-1 text-sm text-stone-600">{t("notifications.intro")}</p>

      {query.isLoading ? (
        <p className="mt-3 text-sm text-stone-500">{t("conversations.loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {t("notifications.error")}
        </p>
      ) : prefs !== undefined ? (
        <div className="mt-3 flex flex-col gap-4">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4"
              checked={prefs.newMatch}
              disabled={mutation.isPending}
              onChange={(event) => mutation.mutate({ newMatch: event.target.checked })}
            />
            <span>
              <span className="font-medium">{t("notifications.newMatch")}</span>
              <span className="block text-stone-600">{t("notifications.newMatchDesc")}</span>
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4"
              checked={prefs.newMessage}
              disabled={mutation.isPending}
              onChange={(event) => mutation.mutate({ newMessage: event.target.checked })}
            />
            <span>
              <span className="font-medium">{t("notifications.newMessage")}</span>
              <span className="block text-stone-600">{t("notifications.newMessageDesc")}</span>
            </span>
          </label>
          {pushAvailable && pushConfigured ? <PushToggle disabled={mutation.isPending} /> : null}
          <p role="status" className="text-sm text-stone-500">
            {mutation.isPending
              ? t("notifications.saving")
              : mutation.isSuccess
                ? t("notifications.saved")
                : t("notifications.defaultOff")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * The per-device push row: the browser subscription this device holds.
 * Opt-in is double — the toggle here AND the browser's own permission
 * prompt. Denied permission or a failed subscribe surfaces a quiet,
 * translatable status (never a nag loop).
 */
function PushToggle({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  // null = still checking this device's subscription (row renders nothing).
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [status, setStatus] = useState<"idle" | "denied" | "error">("idle");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void hasPushSubscription().then((value) => {
      if (!cancelled) setSubscribed(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = async (checked: boolean): Promise<void> => {
    setBusy(true);
    if (checked) {
      const outcome = await enablePush();
      if (outcome.ok) {
        setSubscribed(true);
        setStatus("idle");
      } else if (outcome.reason === "denied") {
        setSubscribed(false);
        setStatus("denied");
      } else {
        setSubscribed(false);
        setStatus("error");
      }
    } else {
      const ok = await disablePush();
      setSubscribed(!ok);
      setStatus(ok ? "idle" : "error");
    }
    setBusy(false);
  };

  if (subscribed === null) return null;

  return (
    <div className="flex flex-col gap-2 border-t border-stone-200 pt-3">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4"
          checked={subscribed}
          disabled={disabled || busy}
          onChange={(event) => void toggle(event.target.checked)}
        />
        <span>
          <span className="font-medium">{t("notifications.pushTitle")}</span>
          <span className="block text-stone-600">{t("notifications.pushDesc")}</span>
        </span>
      </label>
      {status === "denied" ? (
        <p role="status" className="text-sm text-stone-500">
          {t("notifications.pushDenied")}
        </p>
      ) : null}
      {status === "error" ? (
        <p role="alert" className="text-sm text-red-700">
          {t("notifications.pushError")}
        </p>
      ) : null}
    </div>
  );
}
