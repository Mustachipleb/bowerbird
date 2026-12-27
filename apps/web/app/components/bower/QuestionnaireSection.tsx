import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  QUESTIONNAIRE_MAX_VALUES,
  QUESTIONNAIRE_VALUES,
  type Profile,
  type Questionnaire,
} from "@bowerbird/contracts";

import { ChipGroup, type ChipOption } from "~/components/bower/ChipGroup";
import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { Field, SelectInput } from "~/components/ui/Field";
import { PressedLeaf } from "~/components/ui/motifs";

/**
 * Questionnaire section (spec §4.2): curated values (pick up to five, never
 * ranked — they stay a set) and the pace card. Declarations only: no scoring,
 * no comparison, no "profile strength".
 */

const MEETING_PACES = ["meet_soon", "chat_first", "slow"] as const;
const MESSAGING_RHYTHMS = ["daily", "weekly", "depends"] as const;
const DATE_STYLES = ["low_key", "proper_date", "either"] as const;

type Value = (typeof QUESTIONNAIRE_VALUES)[number];

/** lowerCamel-case a slug: "open_mindedness" → "openMindedness". */
function valueKey(slug: string): string {
  return slug
    .split("_")
    .map((part, index) =>
      index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join("");
}

export function QuestionnaireSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const mutation = useSectionSave();

  const [values, setValues] = useState<Value[]>(profile.questionnaire.values ?? []);
  const [meetingPace, setMeetingPace] = useState(
    profile.questionnaire.paceCard?.meetingPace ?? "",
  );
  const [messagingRhythm, setMessagingRhythm] = useState(
    profile.questionnaire.paceCard?.messagingRhythm ?? "",
  );
  const [dateStyle, setDateStyle] = useState(profile.questionnaire.paceCard?.dateStyle ?? "");

  function toggleValue(value: Value): void {
    setValues((current) =>
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }

  const valueOptions: ChipOption<Value>[] = QUESTIONNAIRE_VALUES.map((slug) => ({
    value: slug,
    label: t(`bower.values.${slug}`),
  }));

  function handleSave(): void {
    const paceCard: NonNullable<Questionnaire["paceCard"]> = {};
    if (meetingPace !== "") paceCard.meetingPace = meetingPace as (typeof MEETING_PACES)[number];
    if (messagingRhythm !== "")
      paceCard.messagingRhythm = messagingRhythm as (typeof MESSAGING_RHYTHMS)[number];
    if (dateStyle !== "") paceCard.dateStyle = dateStyle as (typeof DATE_STYLES)[number];

    mutation.mutate({ questionnaire: { values, paceCard } });
  }

  return (
    <SectionCard
      id="bower-questionnaire"
      title={t("bower.questionnaire.title")}
      intro={t("bower.questionnaire.intro")}
      mutation={mutation}
      onSave={handleSave}
    >
      {/* Values as pressed specimens (P6-4): the picks sit on a tinted
          mount like pressed specimens on a cabinet page — the chips
          themselves keep their check + aria-pressed selection state. */}
      <div className="flex flex-col gap-1.5">
        <p className="flex items-center gap-2 text-small font-medium text-ink">
          <PressedLeaf className="h-4 w-4 shrink-0 text-olive" />
          {t("bower.questionnaire.valuesTitle")}
        </p>
        <p className="text-small text-ink-muted">
          {t("bower.questionnaire.valuesSelected", {
            selected: values.length,
            max: QUESTIONNAIRE_MAX_VALUES,
          })}{" "}
          —{" "}
          {t("bower.questionnaire.valuesHint")}
        </p>
        <div className="specimen-mount">
          <ChipGroup
            label={t("bower.questionnaire.valuesTitle")}
            options={valueOptions}
            selected={values}
            onToggle={toggleValue}
            max={QUESTIONNAIRE_MAX_VALUES}
            // Values are a pathless set: cap violations key under
            // "questionnaire.values", the uniqueness refine is pathless ("_").
            error={
              fieldError(mutation, "questionnaire.values") ?? fieldError(mutation, "_")
            }
          />
        </div>
      </div>

      <fieldset className="flex flex-col gap-4">
        <legend className="text-small font-medium text-ink">
          {t("bower.questionnaire.paceTitle")}
        </legend>

        <Field
          label={t("bower.questionnaire.meetingPace")}
          htmlFor="bower-meeting-pace"
          error={fieldError(mutation, "questionnaire.paceCard.meetingPace")}
        >
          <SelectInput
            id="bower-meeting-pace"
            error={fieldError(mutation, "questionnaire.paceCard.meetingPace")}
            value={meetingPace}
            onChange={(event) => setMeetingPace(event.target.value)}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.questionnaire.meetingPacePlaceholder")}</option>
            {MEETING_PACES.map((option) => (
              <option key={option} value={option}>
                {t(`bower.questionnaire.${valueKey(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>

        <Field
          label={t("bower.questionnaire.messagingRhythm")}
          htmlFor="bower-messaging-rhythm"
          error={fieldError(mutation, "questionnaire.paceCard.messagingRhythm")}
        >
          <SelectInput
            id="bower-messaging-rhythm"
            error={fieldError(mutation, "questionnaire.paceCard.messagingRhythm")}
            value={messagingRhythm}
            onChange={(event) => setMessagingRhythm(event.target.value)}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.questionnaire.messagingRhythmPlaceholder")}</option>
            {MESSAGING_RHYTHMS.map((option) => (
              <option key={option} value={option}>
                {t(`bower.questionnaire.${valueKey(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>

        <Field
          label={t("bower.questionnaire.dateStyle")}
          htmlFor="bower-date-style"
          error={fieldError(mutation, "questionnaire.paceCard.dateStyle")}
        >
          <SelectInput
            id="bower-date-style"
            error={fieldError(mutation, "questionnaire.paceCard.dateStyle")}
            value={dateStyle}
            onChange={(event) => setDateStyle(event.target.value)}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.questionnaire.dateStylePlaceholder")}</option>
            {DATE_STYLES.map((option) => (
              <option key={option} value={option}>
                {t(`bower.questionnaire.${valueKey(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
      </fieldset>
    </SectionCard>
  );
}

export default QuestionnaireSection;