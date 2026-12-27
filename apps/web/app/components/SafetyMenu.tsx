import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";

import { REPORT_CATEGORIES, type ReportCategory } from "@bowerbird/contracts";

import { ApiError, api } from "~/lib/api";

import { Button } from "~/components/ui/Button";

/**
 * The member-facing safety controls (M5, spec §3): block + report, offered
 * on introduction cards, the conversation view and anywhere a member
 * appears — one component, one model, everywhere.
 *
 * The model (documented in docs/safety.md):
 * - A block is **bilateral-hiding**: the two members never appear in each
 *   other's introductions or messages, and an existing conversation ends
 *   neutrally. The block itself is NEVER revealed — the blocked member
 *   sees graceful absence, never a "blocked you" state.
 * - A report is **internal** (DSA Art. 16 notice-and-action): the reported
 *   member never sees it, the reporter's identity never crosses, and there
 *   are no public counts. The reporter only ever sees their own status.
 *
 * Confirmations are inline (a stray tap can't block someone) and every
 * error message is neutral — the 429 from the report rate limit gets its
 * own calm copy, never a count or a threat. Visually it stays a quiet
 * disclosure (design.md §5): a tinted panel that says only "Safety &
 * rapport" until opened.
 */
export function SafetyMenu({ userId, onBlocked }: { userId: string; onBlocked?: () => void }) {
  const { t } = useTranslation();
  const id = useId();

  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [category, setCategory] = useState<ReportCategory>("harassment");
  const [details, setDetails] = useState("");

  const blockMutation = useMutation({
    mutationFn: () => api.blockMember(userId),
    onSuccess: () => onBlocked?.(),
  });

  const reportMutation = useMutation({
    mutationFn: () =>
      api.reportMember(userId, category, details.trim() === "" ? undefined : details.trim()),
  });

  const controlClass =
    "w-full rounded-field border border-rule bg-surface p-2 text-small text-ink focus:border-clay";

  return (
    <details className="rounded-card border border-rule bg-panel p-3">
      <summary className="cursor-pointer text-small font-medium text-ink-muted">
        {t("safety.menu")}
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        {/* --- block --------------------------------------------------------- */}
        {blockMutation.isSuccess ? (
          <p role="status" className="text-small text-ink">
            {t("safety.blockDone")}
          </p>
        ) : confirmingBlock ? (
          <div className="flex flex-col gap-3">
            <p className="text-small text-ink">{t("safety.blockConfirm")}</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="destructive" disabled={blockMutation.isPending} onClick={() => blockMutation.mutate()}>
                {blockMutation.isPending ? t("safety.blocking") : t("safety.blockConfirmYes")}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmingBlock(false)}>
                {t("safety.blockConfirmNo")}
              </Button>
            </div>
            {blockMutation.isError && (
              <p role="alert" className="text-small text-oxblood">
                {t("safety.blockError")}
              </p>
            )}
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setConfirmingBlock(true)}>
            {t("safety.block")}
          </Button>
        )}

        {/* --- report (notice-and-action, DSA Art. 16) ------------------------ */}
        {reportMutation.isSuccess ? (
          <p role="status" className="text-small text-ink">
            {t("safety.reportSent")}
          </p>
        ) : (
          <form
            className="flex flex-col gap-3 border-t border-rule pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              reportMutation.mutate();
            }}
          >
            <label htmlFor={`${id}-category`} className="text-small font-medium text-ink">
              {t("safety.reportCategoryLabel")}
            </label>
            <select
              id={`${id}-category`}
              value={category}
              onChange={(event) => setCategory(event.target.value as ReportCategory)}
              className={controlClass}
            >
              {REPORT_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {t(`safety.category.${value}`)}
                </option>
              ))}
            </select>
            <label htmlFor={`${id}-details`} className="text-small font-medium text-ink">
              {t("safety.reportDetailsLabel")}
            </label>
            <textarea
              id={`${id}-details`}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              rows={2}
              maxLength={2000}
              className={controlClass}
            />
            <div>
              <Button type="submit" variant="secondary" disabled={reportMutation.isPending}>
                {reportMutation.isPending ? t("safety.reportSending") : t("safety.reportSubmit")}
              </Button>
            </div>
            {reportMutation.isError && (
              <p role="alert" className="text-small text-oxblood">
                {reportMutation.error instanceof ApiError && reportMutation.error.status === 429
                  ? t("safety.reportRateLimited")
                  : t("safety.reportError")}
              </p>
            )}
          </form>
        )}
      </div>
    </details>
  );
}

export default SafetyMenu;