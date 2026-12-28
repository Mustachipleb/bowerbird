import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";

import { EXIT_FEEDBACK_REASONS, type ExitFeedbackReason } from "@bowerbird/contracts";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { Chip } from "~/components/ui/Chip";

/**
 * The data-rights section of the account page (M5, TODO P3-4 — GDPR
 * Art. 15/17): download everything the product holds about you as JSON, or
 * erase the account for good. The erase is a quiet two-step inline
 * confirmation (no dark patterns — the warning states what happens and
 * what is retained anonymised); the erase mutation itself lives in the
 * account page, which owns the post-erasure session drop + navigation
 * (the same guard pattern as logout).
 *
 * The confirmation carries the optional "why are you leaving?" (product
 * decision 2026-12-28): a closed set of reasons, multi-select, stored
 * anonymously (no member link — see ExitFeedbackService). It never blocks
 * erasure: a skipped question stores nothing, and a failed feedback post
 * is ignored so the departure always goes through.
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
  const [selectedReasons, setSelectedReasons] = useState<ExitFeedbackReason[]>([]);

  const toggleReason = (reason: ExitFeedbackReason) => {
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason],
    );
  };

  const confirmErase = async () => {
    // Feedback travels with the departure, ahead of the erase (the session
    // must still be alive) — but never blocks it.
    if (selectedReasons.length > 0) {
      await api.submitExitFeedback(selectedReasons).catch(() => undefined);
    }
    onErase();
  };

  const cancelConfirm = () => {
    setConfirming(false);
    setSelectedReasons([]);
  };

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
      <h2 id="data-heading" className="font-serif text-h2 text-ink">
        {t("data.title")}
      </h2>
      <p className="text-small text-ink-muted">{t("data.intro")}</p>

      <div className="flex flex-col gap-2 rounded-card border border-rule bg-surface p-4">
        <p className="font-medium text-ink">{t("data.exportTitle")}</p>
        <p className="text-small text-ink-muted">{t("data.exportNote")}</p>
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
          <p role="alert" className="text-small text-oxblood">
            {t("data.exportError")}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-rule bg-surface p-4">
        <p className="font-medium text-ink">{t("data.deleteTitle")}</p>
        <p className="text-small text-ink-muted">{t("data.deleteIntro")}</p>
        {confirming ? (
          <div className="flex flex-col gap-3">
            {/* The optional "why are you leaving?" — anonymous by design,
                skipped by default, never in the way of the departure. */}
            <div className="flex flex-col gap-2">
              <p className="font-medium text-ink">{t("data.deleteWhyTitle")}</p>
              <p className="text-small text-ink-muted">{t("data.deleteWhyNote")}</p>
              <div className="flex flex-wrap gap-2">
                {EXIT_FEEDBACK_REASONS.map((reason) => (
                  <Chip
                    key={reason}
                    selected={selectedReasons.includes(reason)}
                    onClick={() => toggleReason(reason)}
                  >
                    {t(`data.exitReasons.${reason}`)}
                  </Chip>
                ))}
              </div>
            </div>
            <p role="alert" className="text-small text-oxblood">
              {t("data.deleteConfirmWarning")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={erasing} onClick={() => void confirmErase()}>
                {erasing ? t("data.deleting") : t("data.confirmButton")}
              </Button>
              <Button variant="quiet" disabled={erasing} onClick={cancelConfirm}>
                {t("data.cancelButton")}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button variant="quiet" onClick={() => setConfirming(true)}>
              {t("data.deleteButton")}
            </Button>
          </div>
        )}
        {eraseError && (
          <p role="alert" className="text-small text-oxblood">
            {t("data.deleteError")}
          </p>
        )}
      </div>
    </section>
  );
}
