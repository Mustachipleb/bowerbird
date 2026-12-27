import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "~/components/ui/Button";
import { activateUpdate, startPwa } from "~/lib/pwa";

/**
 * The single, quiet "a new version is available" banner (TODO P4-1).
 *
 * Respectful by design: it appears at most once per available update, never
 * reloads anything by itself, and can be dismissed — the member chooses when
 * to move to the new version (activation = SKIP_WAITING + one reload).
 * Renders nothing outside a production browser build with a waiting worker,
 * so it is inert in dev, in tests and for browsers without service workers.
 */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => startPwa(() => setUpdateAvailable(true)), []);

  if (!updateAvailable || dismissed) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-rule bg-surface p-3 shadow-float"
    >
      <div className="mx-auto flex max-w-prose flex-wrap items-center justify-between gap-3">
        <p className="text-small text-ink">{t("pwa.updateAvailable")}</p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void activateUpdate()}>
            {t("pwa.reload")}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setDismissed(true)}>
            {t("pwa.dismiss")}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default UpdatePrompt;
