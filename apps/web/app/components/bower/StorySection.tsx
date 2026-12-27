import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "@bowerbird/contracts";

import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { Field, TextareaInput } from "~/components/ui/Field";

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
      id="bower-story"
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
        <TextareaInput
          id="bower-bio"
          rows={6}
          maxLength={2000}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          disabled={mutation.isPending}
        />
      </Field>
    </SectionCard>
  );
}

export default StorySection;