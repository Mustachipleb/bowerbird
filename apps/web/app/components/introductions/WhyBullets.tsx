import { useTranslation } from "react-i18next";

import type { WhyBullet } from "@bowerbird/contracts";

/**
 * "Why you're seeing them" bullets (spec §4.3): concrete shared
 * declarations only — never a score, rank, percentage or band. Each bullet
 * arrives as a stable key + primitive params (the API wire protocol) and is
 * localized here; the names reuse the member's own bower catalogues
 * (`bower.values.*`, `bower.lookingFor.intent*`, `locale.*`) so a bullet
 * always says exactly what the candidate declared.
 */

/** Capitalise every slug part: "open_ended" → "OpenEnded" (matches the bower's intent keys). */
function intentKey(intent: string): string {
  return intent
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

export function WhyBullets({ bullets }: { bullets: WhyBullet[] }) {
  const { t } = useTranslation();

  function bulletText(bullet: WhyBullet): string {
    const params = bullet.params ?? {};
    switch (bullet.key) {
      case "sharedIntent":
        return t("introductions.why.sharedIntent", {
          intent: t(`bower.lookingFor.intent${intentKey(String(params.intent ?? ""))}`),
        });
      case "sharedValues": {
        const values = Array.isArray(params.values) ? params.values : [];
        return t("introductions.why.sharedValues", {
          values: values.map((slug) => t(`bower.values.${slug}`)).join(", "),
        });
      }
      case "sharedLanguage":
        return t("introductions.why.sharedLanguage", {
          language: t(`locale.${String(params.language ?? "")}`),
        });
      case "sameCity":
        return t("introductions.why.sameCity", { city: String(params.city ?? "") });
      case "elsewhereInBelgium":
        return t("introductions.why.elsewhereInBelgium");
    }
  }

  return (
    <ul className="flex flex-col gap-1 text-sm text-emerald-900">
      {bullets.map((bullet, index) => (
        <li key={`${bullet.key}-${index}`}>
          <span aria-hidden>·</span> {bulletText(bullet)}
        </li>
      ))}
    </ul>
  );
}
