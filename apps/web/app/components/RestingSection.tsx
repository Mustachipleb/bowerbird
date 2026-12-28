import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";

/**
 * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): a member-chosen
 * pause on daily introductions — the product's "leaving is as designed as
 * arriving".
 *
 * The copy rules are the product rules: no dates on the card (the end of a
 * rest is never a countdown), no duration counters, no "days rested", no
 * "you're missing out" line while resting, and the control is always
 * reversible. Resting pauses *new* introductions only — bower, matches and
 * conversations stay exactly as they are, and the card says so.
 *
 * The open-ended pause (product decision 2026-12-28) gets one calm moment:
 * choosing "no end date" surfaces a single question — keep the pause, or
 * delete the account instead? — and nowhere else in the product. It is
 * shown at the moment of choosing, it is dismissible, and it never repeats
 * (no pressure toward leaving, symmetric to the no-pressure-while-resting
 * rule).
 */
export function RestingSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [askingIndefinite, setAskingIndefinite] = useState(false);

  const query = useQuery({
    queryKey: ["resting"],
    queryFn: () => api.getResting(),
  });

  const mutation = useMutation({
    mutationFn: (
      request:
        | { action: "rest"; duration: "1w" | "1m" | "3m" | "indefinite" }
        | { action: "resume" },
    ) => api.setResting(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["resting"] });
      // Today's page may flip between the calm line and the composed day.
      void queryClient.invalidateQueries({ queryKey: ["introductions/today"] });
    },
  });

  const state = query.data;

  /** The question's delete path: the erasure section lives on this page. */
  const goToErasure = () => {
    setAskingIndefinite(false);
    document.getElementById("data-heading")?.scrollIntoView?.({ block: "start" });
  };

  return (
    <section
      aria-labelledby="resting-heading"
      className="rounded-card border border-rule bg-surface p-4"
    >
      <h2 id="resting-heading" className="font-serif text-h3 text-ink">
        {t("account.resting.title")}
      </h2>

      {query.isLoading ? (
        <p className="mt-3 text-small text-ink-muted">{t("conversations.loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="mt-3 text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : state !== undefined && state.resting ? (
        <div className="mt-3 flex flex-col items-start gap-3">
          <p className="text-small text-ink-muted">{t("account.resting.active")}</p>
          <Button
            variant="secondary"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ action: "resume" })}
          >
            {t("account.resting.resume")}
          </Button>
        </div>
      ) : state !== undefined ? (
        <div className="mt-3 flex flex-col items-start gap-3">
          <p className="text-small text-ink-muted">{t("account.resting.intro")}</p>
          {askingIndefinite ? (
            // The one calm moment of the open-ended pause: keep it, or
            // delete instead. Dismissible; never shown anywhere else.
            <div className="flex w-full flex-col items-start gap-3 rounded-card border border-rule bg-panel p-3">
              <p className="font-medium text-ink">
                {t("account.resting.indefiniteQuestionTitle")}
              </p>
              <p className="text-small text-ink-muted">
                {t("account.resting.indefiniteQuestionBody")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => {
                    setAskingIndefinite(false);
                    mutation.mutate({ action: "rest", duration: "indefinite" });
                  }}
                >
                  {t("account.resting.indefiniteConfirm")}
                </Button>
                <Button variant="quiet" disabled={mutation.isPending} onClick={goToErasure}>
                  {t("account.resting.indefiniteDelete")}
                </Button>
                <Button
                  variant="quiet"
                  disabled={mutation.isPending}
                  onClick={() => setAskingIndefinite(false)}
                >
                  {t("account.resting.indefiniteCancel")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ action: "rest", duration: "1w" })}
                >
                  {t("account.resting.week")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ action: "rest", duration: "1m" })}
                >
                  {t("account.resting.month")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ action: "rest", duration: "3m" })}
                >
                  {t("account.resting.threeMonths")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => setAskingIndefinite(true)}
                >
                  {t("account.resting.indefinite")}
                </Button>
              </div>
              <p className="text-small text-ink-muted">{t("account.resting.helper")}</p>
            </>
          )}
        </div>
      ) : null}

      {mutation.isError && (
        <p role="alert" className="mt-3 text-small text-oxblood">
          {t("errors.generic")}
        </p>
      )}
    </section>
  );
}