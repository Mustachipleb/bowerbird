import { useTranslation } from "react-i18next";

import type { IntroductionCandidate, WhyBullet } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";
import { Sprig } from "~/components/ui/motifs";
import { SafetyMenu } from "~/components/SafetyMenu";

import { CandidateFacts } from "~/components/introductions/CandidateFacts";
import { WhyBullets } from "~/components/introductions/WhyBullets";

/**
 * One candidate card of the daily set (spec §4.3): the privacy-floor
 * profile, the why bullets in a quiet panel with a small motif, and the
 * day's single "yes" action (docs/design.md §5).
 *
 * No swipe, no deck, no pass, no counts or streaks — the card is a quiet
 * row, and the only action it offers is the bilateral opt-in "yes" (there is
 * deliberately no "no" to send: interest is only ever yes). The safety
 * controls (M5) live behind a quiet disclosure — block and report are
 * always reachable, never pushed.
 */
export function IntroductionCard({
  candidate,
  why,
  number,
  total,
  disabled,
  sending,
  matched,
  onYes,
  onBlocked,
}: {
  candidate: IntroductionCandidate;
  why: WhyBullet[];
  /** 1-based position in today's set — accessible naming, never a rank. */
  number: number;
  total: number;
  /** Today's single "yes" is already spent (set-level state). */
  disabled: boolean;
  /** This card's yes is being sent. */
  sending: boolean;
  /** You matched with this candidate (both said yes). */
  matched: boolean;
  onYes: (userId: string) => void;
  /** A block on this candidate went through (refetch today's set). */
  onBlocked?: () => void;
}) {
  const { t } = useTranslation();
  const cardLabel = t("introductions.card", { number, total });

  return (
    <article
      aria-label={cardLabel}
      className="flex flex-col gap-4 rounded-card border border-rule bg-surface p-5"
    >
      <CandidateFacts candidate={candidate} />

      {/* The why panel: the concrete declarations behind the introduction —
          never a score (spec §4.3), presented as a quiet tinted panel with
          the sprig motif. */}
      {why.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-card border border-rule bg-panel p-4">
          <p className="flex items-center gap-2 text-eyebrow font-medium text-ink-muted uppercase">
            <Sprig className="h-4 w-4 shrink-0 text-olive" />
            {t("introductions.whyTitle")}
          </p>
          <WhyBullets bullets={why} />
        </div>
      ) : null}

      {matched ? (
        <p className="rounded-card border border-olive/30 bg-olive-soft p-3 text-small font-medium text-ink">
          {t("introductions.matched")}
        </p>
      ) : (
        <Button
          disabled={disabled || sending}
          aria-label={t("introductions.yesAria", { number, total })}
          onClick={() => onYes(candidate.userId)}
        >
          {sending ? t("introductions.yesSending") : t("introductions.yes")}
        </Button>
      )}

      <SafetyMenu userId={candidate.userId} onBlocked={onBlocked} />
    </article>
  );
}

export default IntroductionCard;