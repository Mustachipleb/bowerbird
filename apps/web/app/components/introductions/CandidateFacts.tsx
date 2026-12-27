import { useTranslation } from "react-i18next";

import type { IntroductionCandidate } from "@bowerbird/contracts";

/**
 * The shared candidate block (privacy floor — spec §4.3): the declarations
 * that explain an introduction, and nothing else. No email, no dealbreakers,
 * no raw questionnaire values, no exposure counts — those never cross the API
 * boundary (introductionCandidateSchema), so they cannot be rendered here.
 *
 * The photo is fetched through the authenticated `/api/photos/:id` route —
 * same origin, session cookie travels with the <img> request automatically,
 * and the server decides whether this viewer may see the bytes. Shown as a
 * 4:5 portrait thumb (docs/design.md §5).
 */
export function CandidateFacts({ candidate }: { candidate: IntroductionCandidate }) {
  const { t } = useTranslation();

  const facts = [
    candidate.city,
    candidate.birthYear !== null ? String(candidate.birthYear) : null,
    candidate.languages.length > 0
      ? candidate.languages.map((language) => t(`locale.${language}`)).join(" · ")
      : null,
  ].filter((fact): fact is string => fact !== null);

  return (
    <div className="flex gap-4">
      {candidate.photoIds.length > 0 && (
        <img
          src={`/api/photos/${candidate.photoIds[0]}`}
          alt={t("introductions.photoAlt")}
          className="aspect-4/5 w-24 shrink-0 rounded-field bg-panel object-cover"
        />
      )}
      <div className="flex min-w-0 flex-col gap-1">
        {facts.length > 0 && <p className="text-small text-ink-muted">{facts.join(" · ")}</p>}
        {candidate.pronouns !== null && (
          <p className="text-small text-ink-muted">{candidate.pronouns}</p>
        )}
        {candidate.bio !== null && (
          <p className="text-small leading-relaxed text-pretty text-ink">{candidate.bio}</p>
        )}
      </div>
    </div>
  );
}

export default CandidateFacts;