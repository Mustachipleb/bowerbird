import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";

/**
 * The data-rights section of the account page (M5, TODO P3-4 — GDPR
 * Art. 15/17): download everything the product holds about you as JSON, or
 * erase the account for good. The erase is a quiet two-step inline
 * confirmation (no dark patterns — the warning states what happens and
 * what is retained anonymised); the erase mutation itself lives in the
 * account page, which owns the post-erasure session drop + navigation
 * (the same guard pattern as logout).
 */
export function DataSection({
  onErase,
  erasing,
  eraseError,
}: {
  onErase: () => void;
  erasing: boolean;
  eraseError: boolean;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);

  const exportMutation = useMutation({
    mutationFn: () => api.getExport(),
    onSuccess: (data) => {
      // The export IS downloadable JSON: hand it to the browser as a file.
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bowerbird-export.json";
      anchor.click();
      URL.revokeObjectURL(url);
    },
  });

  return (
    <section aria-labelledby="data-heading" className="flex flex-col gap-4">
      <h2 id="data-heading" className="text-xl font-semibold">
        {t("data.title")}
      </h2>
      <p className="text-sm text-stone-600">{t("data.intro")}</p>

      <div className="flex flex-col gap-2 rounded-lg border border-stone-200 p-4">
        <p className="font-medium">{t("data.exportTitle")}</p>
        <p className="text-sm text-stone-600">{t("data.exportNote")}</p>
        <div>
          <Button
            variant="secondary"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            {exportMutation.isPending ? t("data.exporting") : t("data.exportButton")}
          </Button>
        </div>
        {exportMutation.isError && (
          <p role="alert" className="text-sm text-red-700">
            {t("data.exportError")}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-stone-200 p-4">
        <p className="font-medium">{t("data.deleteTitle")}</p>
        <p className="text-sm text-stone-600">{t("data.deleteIntro")}</p>
        {confirming ? (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-red-700">
              {t("data.deleteConfirmWarning")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={erasing} onClick={() => onErase()}>
                {erasing ? t("data.deleting") : t("data.confirmButton")}
              </Button>
              <Button variant="ghost" disabled={erasing} onClick={() => setConfirming(false)}>
                {t("data.cancelButton")}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              {t("data.deleteButton")}
            </Button>
          </div>
        )}
        {eraseError && (
          <p role="alert" className="text-sm text-red-700">
            {t("data.deleteError")}
          </p>
        )}
      </div>
    </section>
  );
}
