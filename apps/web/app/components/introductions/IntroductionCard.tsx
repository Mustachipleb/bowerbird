import { useTranslation } from "react-i18next";

import type { IntroductionCandidate, WhyBullet } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";
import { SafetyMenu } from "~/components/SafetyMenu";

import { CandidateFacts } from "~/components/introductions/CandidateFacts";
import { WhyBullets } from "~/components/introductions/WhyBullets";

/**
 * One candidate card of the daily set (spec §4.3): the privacy-floor
 * profile, the why bullets and the day's single "yes" action.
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
      className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-white p-4"
    >
      <CandidateFacts candidate={candidate} />
      <WhyBullets bullets={why} />
      {matched ? (
        <p className="text-sm font-medium text-emerald-900">{t("introductions.matched")}</p>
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
