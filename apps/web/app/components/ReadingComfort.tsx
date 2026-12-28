import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  applyReadingComfort,
  loadReadingComfort,
  saveReadingComfort,
  type ReadingComfortPrefs,
} from "~/lib/reading-comfort";

/**
 * Reading comfort (character pass P6-7, TODO P6-7): the on-device
 * controls — larger text and calmer motion. The preference is client-only
 * by decision (docs/design.md §3.11): it lives in `localStorage`, applies
 * as data attributes on `<html>` (no inline styles — CSP), is never sent
 * to the server and never tied to the account. Toggles persist as they
 * are flipped — no save button, nothing to lose.
 */
export function ReadingComfort() {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<ReadingComfortPrefs>(() => loadReadingComfort());
  const [saved, setSaved] = useState(false);

  function update(patch: Partial<ReadingComfortPrefs>): void {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReadingComfort(next);
    applyReadingComfort(next);
    setSaved(true);
  }

  return (
    <section
      aria-labelledby="reading-comfort-heading"
      className="rounded-card border border-rule bg-surface p-4"
    >
      <h2 id="reading-comfort-heading" className="font-serif text-h3 text-ink">
        {t("readingComfort.title")}
      </h2>
      <p className="mt-1 text-small text-ink-muted">{t("readingComfort.intro")}</p>

      <div className="mt-3 flex flex-col gap-4">
        <label className="flex items-start gap-3 text-small text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded-field border-rule accent-clay"
            checked={prefs.largeText}
            onChange={(event) => update({ largeText: event.target.checked })}
          />
          <span>
            <span className="font-medium">{t("readingComfort.largeText")}</span>
            <span className="block text-ink-muted">{t("readingComfort.largeTextDesc")}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-small text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded-field border-rule accent-clay"
            checked={prefs.calmMotion}
            onChange={(event) => update({ calmMotion: event.target.checked })}
          />
          <span>
            <span className="font-medium">{t("readingComfort.calmMotion")}</span>
            <span className="block text-ink-muted">{t("readingComfort.calmMotionDesc")}</span>
          </span>
        </label>
        {saved ? (
          <p role="status" className="text-small text-ink-muted">
            {t("readingComfort.saved")}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default ReadingComfort;