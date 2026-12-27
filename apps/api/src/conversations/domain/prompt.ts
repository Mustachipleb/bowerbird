import type { SharedPrompt } from "@bowerbird/contracts";

import { computeAlignment, type MemberDeclarations } from "../../matching/domain/index.js";

/**
 * The shared conversation prompt (M4, spec §4.5: "matched conversations
 * open with shared prompts — scaffolds, not small talk").
 *
 * Pure and deterministic, and it reuses the matching domain's alignment
 * computation so a prompt says exactly what the introduction why-bullets
 * said — the same shared declarations, the same wording inputs. There is no
 * scoring, no behavioural input and no randomness: identical declarations
 * always produce the identical prompt.
 *
 * Selection order (first match wins):
 * 1. `sharedIntent` — both declared the same looking-for intent;
 * 2. `sharedValues` — at least one shared questionnaire value;
 * 3. `sharedLanguage` — at least one shared spoken language (the locale
 *    fallback counts);
 * 4. `null` — nothing declared in common yet. The UI shows no opener then;
 *    a prompt must never invent declarations (truthfulness, spec §2.2).
 */
export function chooseSharedPrompt(
  viewer: MemberDeclarations,
  counterpart: MemberDeclarations,
): SharedPrompt | null {
  const { shared } = computeAlignment(viewer, counterpart);

  if (shared.sharedIntent && shared.intent !== undefined) {
    return { key: "sharedIntent", params: { intent: shared.intent } };
  }
  if (shared.sharedValues.length > 0) {
    return { key: "sharedValues", params: { values: shared.sharedValues } };
  }
  if (shared.sharedLanguage !== null) {
    return { key: "sharedLanguage", params: { language: shared.sharedLanguage } };
  }
  return null;
}
