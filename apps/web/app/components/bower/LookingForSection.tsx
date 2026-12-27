import { useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "@bowerbird/contracts";

import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { Field, SelectInput, TextInput } from "~/components/ui/Field";

/**
 * Looking-for section (spec §4.2 layer 1): intent, relationship style,
 * birth year (declaration data for mutual age-range matching — never date of
 * birth), coarse city, and the age range the member is open to.
 */

const INTENTS = ["relationship", "friends", "open_ended"] as const;
const STYLES = ["monogamous", "open", "polyamorous", "exploring"] as const;

type NumberField = "birthYear" | "ageRangeMin" | "ageRangeMax";

/**
 * Parse a numeric input: empty clears the field (null); anything that is not
 * a whole number is *invalid*, not silently cleared (audit F6: the old
 * numberOrNull turned "2.5" into null and lost the member's input without a
 * word). Invalid fields block the save and get a localized error.
 */
function parseInteger(value: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = value.trim();
  if (trimmed === "") return { ok: true, value: null };
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? { ok: true, value: parsed } : { ok: false };
}

export function LookingForSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const mutation = useSectionSave();

  const [intent, setIntent] = useState<string>(profile.intent ?? "");
  const [relationshipStyle, setRelationshipStyle] = useState<string>(
    profile.relationshipStyle ?? "",
  );
  const [birthYear, setBirthYear] = useState(
    profile.birthYear === null ? "" : String(profile.birthYear),
  );
  const [city, setCity] = useState(profile.city ?? "");
  const [ageMin, setAgeMin] = useState(
    profile.ageRangeMin === null ? "" : String(profile.ageRangeMin),
  );
  const [ageMax, setAgeMax] = useState(
    profile.ageRangeMax === null ? "" : String(profile.ageRangeMax),
  );
  const [invalid, setInvalid] = useState<Partial<Record<NumberField, boolean>>>({});

  // The order rule is validated server-side (shared schema); surface it under
  // the minimum-age control — the refine carries no single field path.
  const ageError =
    fieldError(mutation, "ageRangeMin") ?? fieldError(mutation, "ageRangeMax") ?? fieldError(mutation, "_");
  const invalidNumber = t("errors.invalidNumber");
  const birthYearError =
    fieldError(mutation, "birthYear") ?? (invalid.birthYear === true ? invalidNumber : undefined);
  const ageMinError = ageError ?? (invalid.ageRangeMin === true ? invalidNumber : undefined);
  const ageMaxError =
    fieldError(mutation, "ageRangeMax") ?? (invalid.ageRangeMax === true ? invalidNumber : undefined);

  /** Typing in an invalid field clears its error — the member is fixing it. */
  function onNumberChange(
    set: (value: string) => void,
    field: NumberField,
  ): (event: ChangeEvent<HTMLInputElement>) => void {
    return (event) => {
      set(event.target.value);
      if (invalid[field] === true) {
        setInvalid((current) => ({ ...current, [field]: false }));
      }
    };
  }

  function handleSave(): void {
    const by = parseInteger(birthYear);
    const min = parseInteger(ageMin);
    const max = parseInteger(ageMax);

    const nextInvalid: Partial<Record<NumberField, boolean>> = {};
    if (!by.ok) nextInvalid.birthYear = true;
    if (!min.ok) nextInvalid.ageRangeMin = true;
    if (!max.ok) nextInvalid.ageRangeMax = true;
    setInvalid(nextInvalid);
    // Invalid input surfaces below instead of being sent (or silently
    // cleared) — nothing travels until every numeric field parses.
    if (!by.ok || !min.ok || !max.ok) {
      return;
    }

    mutation.mutate({
      intent: intent === "" ? null : (intent as Profile["intent"]),
      relationshipStyle: relationshipStyle === "" ? null : (relationshipStyle as Profile["relationshipStyle"]),
      birthYear: by.value,
      city: city.trim() === "" ? null : city.trim(),
      ageRangeMin: min.value,
      ageRangeMax: max.value,
    });
  }

  return (
    <SectionCard
      id="bower-looking-for"
      title={t("bower.lookingFor.title")}
      intro={t("bower.lookingFor.intro")}
      mutation={mutation}
      onSave={handleSave}
    >
      <Field
        label={t("bower.lookingFor.intent")}
        htmlFor="bower-intent"
        error={fieldError(mutation, "intent")}
      >
        <SelectInput
          id="bower-intent"
          value={intent}
          onChange={(event) => setIntent(event.target.value)}
          error={fieldError(mutation, "intent")}
          disabled={mutation.isPending}
        >
          <option value="">{t("bower.lookingFor.intentPlaceholder")}</option>
          {INTENTS.map((option) => (
            <option key={option} value={option}>
              {t(
                `bower.lookingFor.intent${option
                  .split("_")
                  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                  .join("")}`,
              )}
            </option>
          ))}
        </SelectInput>
      </Field>

      <Field
        label={t("bower.lookingFor.relationshipStyle")}
        htmlFor="bower-relationship-style"
        error={fieldError(mutation, "relationshipStyle")}
      >
        <SelectInput
          id="bower-relationship-style"
          value={relationshipStyle}
          onChange={(event) => setRelationshipStyle(event.target.value)}
          error={fieldError(mutation, "relationshipStyle")}
          disabled={mutation.isPending}
        >
          <option value="">{t("bower.lookingFor.relationshipStylePlaceholder")}</option>
          {STYLES.map((option) => (
            <option key={option} value={option}>
              {t(`bower.lookingFor.rs${option.charAt(0).toUpperCase()}${option.slice(1)}`)}
            </option>
          ))}
        </SelectInput>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("bower.lookingFor.birthYear")}
          htmlFor="bower-birth-year"
          hint={t("bower.lookingFor.birthYearHint")}
          error={birthYearError}
        >
          <TextInput
            id="bower-birth-year"
            type="number"
            inputMode="numeric"
            min={1900}
            max={new Date().getFullYear() - 18}
            step={1}
            value={birthYear}
            onChange={onNumberChange(setBirthYear, "birthYear")}
            error={birthYearError}
            disabled={mutation.isPending}
          />
        </Field>

        <Field
          label={t("bower.lookingFor.city")}
          htmlFor="bower-city"
          hint={t("bower.lookingFor.cityHint")}
          error={fieldError(mutation, "city")}
        >
          <TextInput
            id="bower-city"
            type="text"
            autoComplete="address-level2"
            maxLength={80}
            value={city}
            onChange={(event) => setCity(event.target.value)}
            error={fieldError(mutation, "city")}
            disabled={mutation.isPending}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-small font-medium text-ink">{t("bower.lookingFor.ageRange")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t("bower.lookingFor.ageRangeMin")}
            htmlFor="bower-age-min"
            error={ageMinError}
          >
            <TextInput
              id="bower-age-min"
              type="number"
              inputMode="numeric"
              min={18}
              max={99}
              step={1}
              value={ageMin}
              onChange={onNumberChange(setAgeMin, "ageRangeMin")}
              error={ageMinError}
              disabled={mutation.isPending}
            />
          </Field>
          <Field
            label={t("bower.lookingFor.ageRangeMax")}
            htmlFor="bower-age-max"
            error={ageMaxError}
          >
            <TextInput
              id="bower-age-max"
              type="number"
              inputMode="numeric"
              min={18}
              max={99}
              step={1}
              value={ageMax}
              onChange={onNumberChange(setAgeMax, "ageRangeMax")}
              error={ageMaxError}
              disabled={mutation.isPending}
            />
          </Field>
        </div>
      </div>
    </SectionCard>
  );
}

export default LookingForSection;