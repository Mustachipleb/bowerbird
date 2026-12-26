import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "@bowerbird/contracts";

import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { Field } from "~/components/ui/Field";

/**
 * Story section: a bio in the member's own voice. Deliberately plain — no
 * prompts, no character counters gamified, no "profile strength" (spec §4.1).
 */
export function StorySection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const mutation = useSectionSave();
  const [bio, setBio] = useState(profile.bio ?? "");

  function handleSave(): void {
    mutation.mutate({ bio: bio.trim() === "" ? null : bio.trim() });
  }

  return (
    <SectionCard
      title={t("bower.story.title")}
      intro={t("bower.story.intro")}
      mutation={mutation}
      onSave={handleSave}
    >
      <Field
        label={t("bower.story.bio")}
        htmlFor="bower-bio"
        hint={t("bower.story.bioHint")}
        error={fieldError(mutation, "bio")}
      >
        <textarea
          id="bower-bio"
          rows={6}
          maxLength={2000}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          aria-invalid={fieldError(mutation, "bio") !== undefined}
          aria-describedby={fieldError(mutation, "bio") !== undefined ? "bower-bio-error" : undefined}
          disabled={mutation.isPending}
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-100"
        />
      </Field>
    </SectionCard>
  );
}

export default StorySection;