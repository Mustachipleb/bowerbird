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
 */
export function RestingSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["resting"],
    queryFn: () => api.getResting(),
  });

  const mutation = useMutation({
    mutationFn: (request: { action: "rest"; duration: "1w" | "1m" | "3m" } | { action: "resume" }) =>
      api.setResting(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["resting"] });
      // Today's page may flip between the calm line and the composed day.
      void queryClient.invalidateQueries({ queryKey: ["introductions/today"] });
    },
  });

  const state = query.data;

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
          </div>
          <p className="text-small text-ink-muted">{t("account.resting.helper")}</p>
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