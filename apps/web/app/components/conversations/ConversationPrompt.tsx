import { useTranslation } from "react-i18next";

import type { SharedPrompt } from "@bowerbird/contracts";

/**
 * The conversation opener (M4, spec §4.5: "matched conversations open with
 * shared prompts — scaffolds, not small talk"). The prompt arrives as a
 * stable key + primitive params and is localized here; the names reuse the
 * members' own bower catalogues (`bower.values.*`,
 * `bower.lookingFor.intent*`, `locale.*`) so an opener always says exactly
 * what both members declared — never a score, never an invented fact.
 *
 * `null` is a valid state (nothing declared in common yet): render nothing.
 */
export function ConversationPrompt({ prompt }: { prompt: SharedPrompt | null }) {
  const { t } = useTranslation();

  if (prompt === null) return null;

  const params = prompt.params ?? {};
  let text: string;
  switch (prompt.key) {
    case "sharedIntent":
      text = t("conversations.prompt.sharedIntent", {
        intent: t(`bower.lookingFor.intent${intentKey(String(params.intent ?? ""))}`),
      });
      break;
    case "sharedValues": {
      const values = Array.isArray(params.values) ? params.values : [];
      text = t("conversations.prompt.sharedValues", {
        values: values.map((slug) => t(`bower.values.${slug}`)).join(", "),
      });
      break;
    }
    case "sharedLanguage":
      text = t("conversations.prompt.sharedLanguage", {
        language: t(`locale.${String(params.language ?? "")}`),
      });
      break;
  }

  return (
    <p className="rounded-md border border-emerald-800 bg-emerald-50 p-3 text-sm text-emerald-900">
      <span className="font-medium">{t("conversations.thread.promptHeader")}: </span>
      {text}
    </p>
  );
}

/** Capitalise every slug part: "open_ended" → "OpenEnded" (matches the bower's intent keys). */
function intentKey(intent: string): string {
  return intent
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}
