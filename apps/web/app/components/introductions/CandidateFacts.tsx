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
 * and the server decides whether this viewer may see the bytes.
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
          className="h-24 w-24 shrink-0 rounded-lg bg-stone-100 object-cover"
        />
      )}
      <div className="flex min-w-0 flex-col gap-1">
        {facts.length > 0 && <p className="text-sm text-stone-600">{facts.join(" · ")}</p>}
        {candidate.pronouns !== null && (
          <p className="text-sm text-stone-600">{candidate.pronouns}</p>
        )}
        {candidate.bio !== null && (
          <p className="text-sm leading-relaxed text-pretty">{candidate.bio}</p>
        )}
      </div>
    </div>
  );
}
