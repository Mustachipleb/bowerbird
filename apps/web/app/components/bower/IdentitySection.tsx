import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Attraction, Profile } from "@bowerbird/contracts";

import { ChipGroup, type ChipOption } from "~/components/bower/ChipGroup";
import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { Field, SelectInput, TextInput } from "~/components/ui/Field";

/**
 * Identity section (spec §4.1): gender, pronouns and attraction — GDPR Art. 9
 * special-category data, so every field is optional with an explicit
 * "not declared"/"prefer not to say" option, and nothing else on the page
 * depends on it. Attraction is a set (all three = everyone); no orientation
 * labels are collected (product decision 2026-12-26).
 */

const GENDERS = ["woman", "man", "nonbinary", "undisclosed"] as const;
const ATTRACTIONS: Attraction[] = ["women", "men", "nonbinary_people"];

export function IdentitySection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const mutation = useSectionSave();

  const [gender, setGender] = useState<string>(profile.gender ?? "");
  const [genderNote, setGenderNote] = useState(profile.genderNote ?? "");
  const [pronouns, setPronouns] = useState(profile.pronouns ?? "");
  const [attraction, setAttraction] = useState<Attraction[]>(profile.attraction);

  function toggleAttraction(value: Attraction): void {
    setAttraction((current) =>
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }

  const attractionOptions: ChipOption<Attraction>[] = ATTRACTIONS.map((value) => ({
    value,
    label:
      value === "women"
        ? t("bower.identity.attractionWomen")
        : value === "men"
          ? t("bower.identity.attractionMen")
          : t("bower.identity.attractionNonbinary"),
  }));

  function handleSave(): void {
    mutation.mutate({
      gender: gender === "" ? null : (gender as Profile["gender"]),
      genderNote: genderNote.trim() === "" ? null : genderNote.trim(),
      pronouns: pronouns.trim() === "" ? null : pronouns.trim(),
      attraction,
    });
  }

  return (
    <SectionCard
      title={t("bower.identity.title")}
      intro={t("bower.identity.intro")}
      mutation={mutation}
      onSave={handleSave}
    >
      <Field
        label={t("bower.identity.gender")}
        htmlFor="bower-gender"
        error={fieldError(mutation, "gender")}
      >
        <SelectInput
          id="bower-gender"
          value={gender}
          onChange={(event) => setGender(event.target.value)}
          error={fieldError(mutation, "gender")}
          disabled={mutation.isPending}
        >
          <option value="">{t("bower.identity.genderPlaceholder")}</option>
          {GENDERS.map((option) => (
            <option key={option} value={option}>
              {t(`bower.identity.gender${option.charAt(0).toUpperCase()}${option.slice(1)}`)}
            </option>
          ))}
        </SelectInput>
      </Field>

      <Field
        label={t("bower.identity.genderNote")}
        htmlFor="bower-gender-note"
        hint={t("bower.identity.genderNoteHint")}
        error={fieldError(mutation, "genderNote")}
      >
        <TextInput
          id="bower-gender-note"
          type="text"
          maxLength={80}
          value={genderNote}
          onChange={(event) => setGenderNote(event.target.value)}
          error={fieldError(mutation, "genderNote")}
          disabled={mutation.isPending}
        />
      </Field>

      <Field
        label={t("bower.identity.pronouns")}
        htmlFor="bower-pronouns"
        error={fieldError(mutation, "pronouns")}
      >
        <TextInput
          id="bower-pronouns"
          type="text"
          placeholder={t("bower.identity.pronounsPlaceholder")}
          maxLength={40}
          value={pronouns}
          onChange={(event) => setPronouns(event.target.value)}
          error={fieldError(mutation, "pronouns")}
          disabled={mutation.isPending}
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium text-stone-700">{t("bower.identity.attraction")}</p>
        <ChipGroup
          label={t("bower.identity.attraction")}
          options={attractionOptions}
          selected={attraction}
          onToggle={toggleAttraction}
        />
        <p className="text-sm text-stone-500">{t("bower.identity.attractionHint")}</p>
      </div>
    </SectionCard>
  );
}

export default IdentitySection;