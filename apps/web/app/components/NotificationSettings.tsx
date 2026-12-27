import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";

import { api } from "~/lib/api";

/**
 * Notification preferences (M4, product decision 2026-12-26): opt-in,
 * default **off**. Two event types exist — "new match" and "new message" —
 * and the UI can only offer those two: there is no "someone liked you", no
 * reminder and no re-engagement toggle anywhere, because the product
 * deliberately has none. Every email says how to turn notifications off;
 * this card is that place.
 */
export function NotificationSettings() {
  const { t } = useTranslation();

  const query = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => api.getNotificationPreferences(),
  });

  const mutation = useMutation({
    mutationFn: (patch: { newMatch?: boolean; newMessage?: boolean }) =>
      api.updateNotificationPreferences(patch),
    onSuccess: () => {
      void query.refetch();
    },
  });

  const prefs = query.data;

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
