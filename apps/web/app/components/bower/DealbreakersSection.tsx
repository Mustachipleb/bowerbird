import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Dealbreakers, Profile } from "@bowerbird/contracts";

import { SectionCard, fieldError } from "~/components/bower/SectionCard";
import { useSectionSave } from "~/components/bower/use-section-save";
import { CheckboxField, Field, SelectInput } from "~/components/ui/Field";

/**
 * Dealbreakers section (spec §4.2 layer 1): structured boundaries, not a
 * scored quiz — the mismatches that would end things early. All topics are
 * optional; saving replaces the whole structured value (omitted topics are
 * cleared), which is why the UI always shows every topic.
 *
 * The smoking topic carries the conditional deep-dive: "would you quit
 * entirely?" is only asked — and only sent — for occasional smokers
 * (product review 2026-12-26; the server rejects it otherwise).
 *
 * Partner declarations ("non-smokers only", "shares my faith", …) only
 * travel with their own topic — the save drops them without one — so their
 * controls only appear once the topic is declared, and clearing the topic
 * clears the partner too (audit F7: no silent drops).
 */

const CHILDREN_POSITIONS = ["want", "dont_want", "unsure"] as const;
const SMOKING_HABITS = ["non_smoker", "occasional", "regular"] as const;
const SMOKING_PARTNERS = ["non_smoker_only", "no_preference"] as const;
const FAITH_PRACTICES = [
  "not_religious",
  "spiritual_not_religious",
  "religious",
  "undisclosed",
] as const;
const FAITH_PARTNERS = ["shares_my_faith", "open_to_different_faith", "no_preference"] as const;
const POLITICS_ENGAGEMENTS = ["active", "interested", "not_interested", "undisclosed"] as const;
const POLITICS_PARTNERS = [
  "shares_my_views",
  "open_to_different_views_moderate",
  "no_preference",
] as const;
const RS_REQUIREMENTS = ["must_be_same", "compatible_enough", "no_preference"] as const;

interface TopicState {
  childrenPosition: string;
  smokingHabit: string;
  smokingWillingToQuit: boolean;
  smokingPartner: string;
  faithPractice: string;
  faithPartner: string;
  politicsEngagement: string;
  politicsPartner: string;
  rsRequirement: string;
}

/** Catalog key suffix from an enum slug: "dont_want" → "DontWant". */
function cap(slug: string): string {
  return slug
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function toState(dealbreakers: Dealbreakers): TopicState {
  return {
    childrenPosition: dealbreakers.children?.position ?? "",
    smokingHabit: dealbreakers.smoking?.habit ?? "",
    smokingWillingToQuit: dealbreakers.smoking?.willingToQuit ?? false,
    smokingPartner: dealbreakers.smoking?.partner ?? "",
    faithPractice: dealbreakers.faith?.practice ?? "",
    faithPartner: dealbreakers.faith?.partner ?? "",
    politicsEngagement: dealbreakers.politics?.engagement ?? "",
    politicsPartner: dealbreakers.politics?.partner ?? "",
    rsRequirement: dealbreakers.relationshipStyle?.requirement ?? "",
  };
}

export function DealbreakersSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const mutation = useSectionSave();
  const [state, setState] = useState<TopicState>(() => toState(profile.dealbreakers));

  function set<K extends keyof TopicState>(key: K, value: TopicState[K]): void {
    setState((current) => ({ ...current, [key]: value }));
  }

  function handleSave(): void {
    // Build the structured value from scratch: topics left empty are simply
    // absent, and willingToQuit only ever travels with an occasional habit.
    const dealbreakers: Dealbreakers = {};

    if (state.childrenPosition !== "") {
      dealbreakers.children = {
        position: state.childrenPosition as (typeof CHILDREN_POSITIONS)[number],
      };
    }
    if (state.smokingHabit !== "") {
      const smoking: NonNullable<Dealbreakers["smoking"]> = {
        habit: state.smokingHabit as (typeof SMOKING_HABITS)[number],
      };
      if (state.smokingHabit === "occasional") {
        smoking.willingToQuit = state.smokingWillingToQuit;
      }
      if (state.smokingPartner !== "") {
        smoking.partner = state.smokingPartner as (typeof SMOKING_PARTNERS)[number];
      }
      dealbreakers.smoking = smoking;
    }
    if (state.faithPractice !== "") {
      const faith: NonNullable<Dealbreakers["faith"]> = {
        practice: state.faithPractice as (typeof FAITH_PRACTICES)[number],
      };
      if (state.faithPartner !== "") {
        faith.partner = state.faithPartner as (typeof FAITH_PARTNERS)[number];
      }
      dealbreakers.faith = faith;
    }
    if (state.politicsEngagement !== "") {
      const politics: NonNullable<Dealbreakers["politics"]> = {
        engagement: state.politicsEngagement as (typeof POLITICS_ENGAGEMENTS)[number],
      };
      if (state.politicsPartner !== "") {
        politics.partner = state.politicsPartner as (typeof POLITICS_PARTNERS)[number];
      }
      dealbreakers.politics = politics;
    }
    if (state.rsRequirement !== "") {
      dealbreakers.relationshipStyle = {
        requirement: state.rsRequirement as (typeof RS_REQUIREMENTS)[number],
      };
    }

    mutation.mutate({ dealbreakers });
  }

  return (
    <SectionCard
      id="bower-dealbreakers"
      title={t("bower.dealbreakers.title")}
      intro={t("bower.dealbreakers.intro")}
      mutation={mutation}
      onSave={handleSave}
    >
      <Field
        label={t("bower.dealbreakers.children")}
        htmlFor="bower-children"
        error={fieldError(mutation, "dealbreakers.children.position")}
        labelClassName="field-tag"
      >
        <SelectInput
          id="bower-children"
          error={fieldError(mutation, "dealbreakers.children.position")}
          value={state.childrenPosition}
          onChange={(event) => set("childrenPosition", event.target.value)}
          disabled={mutation.isPending}
        >
          <option value="">{t("bower.dealbreakers.notDeclared")}</option>
          {CHILDREN_POSITIONS.map((option) => (
            <option key={option} value={option}>
              {t(`bower.dealbreakers.children${cap(option)}`)}
            </option>
          ))}
        </SelectInput>
      </Field>

      <fieldset className="flex flex-col gap-4">
        <legend className="field-tag text-small font-medium text-ink">
          {t("bower.dealbreakers.smoking")}
        </legend>
        <Field
          label={t("bower.dealbreakers.smokingHabit")}
          htmlFor="bower-smoking-habit"
          error={fieldError(mutation, "dealbreakers.smoking.habit")}
          labelClassName="field-tag"
        >
          <SelectInput
            id="bower-smoking-habit"
            error={fieldError(mutation, "dealbreakers.smoking.habit")}
            value={state.smokingHabit}
            onChange={(event) => {
              const habit = event.target.value;
              set("smokingHabit", habit);
              // Clearing the topic clears its partner declaration with it.
              if (habit === "") set("smokingPartner", "");
            }}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.dealbreakers.notDeclared")}</option>
            {SMOKING_HABITS.map((option) => (
              <option key={option} value={option}>
                {t(`bower.dealbreakers.smoking${cap(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>

        {state.smokingHabit === "occasional" ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-small text-ink">{t("bower.dealbreakers.willingToQuit")}</p>
            <CheckboxField
              id="bower-smoking-quit"
              label={t("bower.dealbreakers.willingToQuitYes")}
              checked={state.smokingWillingToQuit}
              onChange={(checked) => set("smokingWillingToQuit", checked)}
              error={fieldError(mutation, "dealbreakers.smoking.willingToQuit")}
              disabled={mutation.isPending}
            />
          </div>
        ) : null}

        {state.smokingHabit !== "" ? (
          <Field
            label={t("bower.dealbreakers.smokingPartner")}
            htmlFor="bower-smoking-partner"
            error={fieldError(mutation, "dealbreakers.smoking.partner")}
            labelClassName="field-tag"
          >
            <SelectInput
              id="bower-smoking-partner"
              error={fieldError(mutation, "dealbreakers.smoking.partner")}
              value={state.smokingPartner}
              onChange={(event) => set("smokingPartner", event.target.value)}
              disabled={mutation.isPending}
            >
              <option value="">{t("bower.dealbreakers.notDeclared")}</option>
              {SMOKING_PARTNERS.map((option) => (
                <option key={option} value={option}>
                  {t(`bower.dealbreakers.smokingPartner${cap(option)}`)}
                </option>
              ))}
            </SelectInput>
          </Field>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="field-tag text-small font-medium text-ink">
          {t("bower.dealbreakers.faith")}
        </legend>
        <Field
          label={t("bower.dealbreakers.faithPractice")}
          htmlFor="bower-faith-practice"
          error={fieldError(mutation, "dealbreakers.faith.practice")}
          labelClassName="field-tag"
        >
          <SelectInput
            id="bower-faith-practice"
            error={fieldError(mutation, "dealbreakers.faith.practice")}
            value={state.faithPractice}
            onChange={(event) => {
              const practice = event.target.value;
              set("faithPractice", practice);
              // Clearing the topic clears its partner declaration with it.
              if (practice === "") set("faithPartner", "");
            }}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.dealbreakers.notDeclared")}</option>
            {FAITH_PRACTICES.map((option) => (
              <option key={option} value={option}>
                {t(`bower.dealbreakers.faith${cap(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
        {state.faithPractice !== "" ? (
          <Field
            label={t("bower.dealbreakers.faithPartner")}
            htmlFor="bower-faith-partner"
            error={fieldError(mutation, "dealbreakers.faith.partner")}
            labelClassName="field-tag"
          >
            <SelectInput
              id="bower-faith-partner"
              error={fieldError(mutation, "dealbreakers.faith.partner")}
              value={state.faithPartner}
              onChange={(event) => set("faithPartner", event.target.value)}
              disabled={mutation.isPending}
            >
              <option value="">{t("bower.dealbreakers.notDeclared")}</option>
              {FAITH_PARTNERS.map((option) => (
                <option key={option} value={option}>
                  {t(`bower.dealbreakers.faithPartner${cap(option)}`)}
                </option>
              ))}
            </SelectInput>
          </Field>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="field-tag text-small font-medium text-ink">
          {t("bower.dealbreakers.politics")}
        </legend>
        <Field
          label={t("bower.dealbreakers.politicsEngagement")}
          htmlFor="bower-politics-engagement"
          error={fieldError(mutation, "dealbreakers.politics.engagement")}
          labelClassName="field-tag"
        >
          <SelectInput
            id="bower-politics-engagement"
            error={fieldError(mutation, "dealbreakers.politics.engagement")}
            value={state.politicsEngagement}
            onChange={(event) => {
              const engagement = event.target.value;
              set("politicsEngagement", engagement);
              // Clearing the topic clears its partner declaration with it.
              if (engagement === "") set("politicsPartner", "");
            }}
            disabled={mutation.isPending}
          >
            <option value="">{t("bower.dealbreakers.notDeclared")}</option>
            {POLITICS_ENGAGEMENTS.map((option) => (
              <option key={option} value={option}>
                {t(`bower.dealbreakers.politics${cap(option)}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
        {state.politicsEngagement !== "" ? (
          <Field
            label={t("bower.dealbreakers.politicsPartner")}
            htmlFor="bower-politics-partner"
            error={fieldError(mutation, "dealbreakers.politics.partner")}
            labelClassName="field-tag"
          >
            <SelectInput
              id="bower-politics-partner"
              error={fieldError(mutation, "dealbreakers.politics.partner")}
              value={state.politicsPartner}
              onChange={(event) => set("politicsPartner", event.target.value)}
              disabled={mutation.isPending}
            >
              <option value="">{t("bower.dealbreakers.notDeclared")}</option>
              {POLITICS_PARTNERS.map((option) => (
                <option key={option} value={option}>
                  {t(`bower.dealbreakers.politicsPartner${cap(option)}`)}
                </option>
              ))}
            </SelectInput>
          </Field>
        ) : null}
      </fieldset>

      <Field
        label={t("bower.dealbreakers.rsRequirement")}
        htmlFor="bower-rs-requirement"
        error={fieldError(mutation, "dealbreakers.relationshipStyle.requirement")}
        labelClassName="field-tag"
      >
        <SelectInput
          id="bower-rs-requirement"
          error={fieldError(mutation, "dealbreakers.relationshipStyle.requirement")}
          value={state.rsRequirement}
          onChange={(event) => set("rsRequirement", event.target.value)}
          disabled={mutation.isPending}
        >
          <option value="">{t("bower.dealbreakers.notDeclared")}</option>
          {RS_REQUIREMENTS.map((option) => (
            <option key={option} value={option}>
              {t(`bower.dealbreakers.rsr${cap(option)}`)}
            </option>
          ))}
        </SelectInput>
      </Field>
    </SectionCard>
  );
}

export default DealbreakersSection;
