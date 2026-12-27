import { z } from "zod";

/**
 * The bower — profile identity and declarations (spec §4.1, §4.2).
 *
 * Hard rules encoded here:
 * - Everything is self-declared and optional: the profile is built up in
 *   sections over weeks, with no completeness metric and no completion
 *   pressure (spec §4.1). An empty profile is valid.
 * - Gender identity and sexual orientation are GDPR Art. 9 special-category
 *   data: genuinely optional, "undisclosed" available, and never required
 *   for anything (spec §6.1).
 * - The questionnaire is a set of declarations — never a scored quiz, never
 *   ranked (spec §4.2 anti-gamification guardrails).
 * - No age-assurance machinery lives here: 18+ is attested at signup
 *   (M1); birth year is declaration data for matching only (product
 *   decision 2026-12-26, docs/architecture.md §9.3).
 */

// --- spoken languages (product decision 2026-12-26) ----------------------------

/**
 * The languages a member speaks, declared on the bower. Mirrors the UI
 * locale set for now (nl/fr/en, spec §3); kept as its own schema so a
 * future spoken language (e.g. German) is a one-line addition here without
 * touching locale routing.
 */
export const languageSchema = z.enum(["nl", "fr", "en"]);
export type Language = z.infer<typeof languageSchema>;

/**
 * 1–3 unique languages. An empty list is NOT valid: undeclared means `null`
 * on update (stored as `[]`), which matching resolves to the account locale
 * as a single declared language — never inferred from behaviour.
 */
export const languagesSchema = z
  .array(languageSchema)
  .min(1)
  .max(3)
  .refine((languages) => new Set(languages).size === languages.length, {
    message: "Languages must be unique",
    params: { rule: "languagesUnique" },
  });

// --- identity (special-category; optional, undisclosed everywhere) -----------

export const genderSchema = z.enum(["woman", "man", "nonbinary", "undisclosed"]);
export type Gender = z.infer<typeof genderSchema>;

/** Free text (≤ 40 chars) — covers she/her, they/them, neopronouns, … */
export const pronounsSchema = z.string().trim().min(2).max(40);

/** Self-description for people whose gender is not in the buckets (≤ 80). */
export const genderNoteSchema = z.string().trim().min(2).max(80);

/**
 * Attraction is a *set*: selecting all three is "everyone". No orientation
 * labels are collected — they are implied by the gender + attraction pair
 * (product decision 2026-12-26); matching only ever needs this set.
 */
export const attractionSchema = z.enum(["women", "men", "nonbinary_people"]);
export type Attraction = z.infer<typeof attractionSchema>;

export const attractionSetSchema = z
  .array(attractionSchema)
  .max(3)
  .refine((set) => new Set(set).size === set.length, {
    message: "Attraction options must be unique",
    params: { rule: "attractionUnique" },
  });

// --- what you're looking for ---------------------------------------------------

export const intentSchema = z.enum(["relationship", "friends", "open_ended"]);
export type Intent = z.infer<typeof intentSchema>;

export const relationshipStyleSchema = z.enum(["monogamous", "open", "polyamorous", "exploring"]);
export type RelationshipStyle = z.infer<typeof relationshipStyleSchema>;

/** Declaration data for mutual age-range matching (spec §4.2 layer 1). */
export const BIRTH_YEAR_EARLIEST = 1900;

/**
 * Birth year is declaration data for matching only. The "at least 18 years
 * ago" bound is evaluated at parse time, not once at import: the schema
 * stays correct across a year boundary without a deploy (audit F6), and the
 * bound rides a stable rule param so the web can localise it
 * (`errors.rules.birthYearAdult`).
 */
export const birthYearSchema = z
  .number()
  .int()
  .min(BIRTH_YEAR_EARLIEST)
  .refine((year) => year <= new Date().getFullYear() - 18, {
    message: "birthYear must be at least 18 years ago",
    params: { rule: "birthYearAdult" },
  });

/** Coarse, self-declared — never precise geolocation (spec §3). */
export const citySchema = z.string().trim().min(2).max(80);

export const ageRangeMinSchema = z.number().int().min(18).max(99);
export const ageRangeMaxSchema = z.number().int().min(18).max(99);

export const bioSchema = z.string().trim().max(2000);

// --- dealbreakers (structured boundaries, spec §4.2 layer 1) ---------------------

/** Children: position only — a want/don't-want mismatch is the dealbreaker. */
export const childrenPositionSchema = z.enum(["want", "dont_want", "unsure"]);

export const smokingHabitSchema = z.enum(["non_smoker", "occasional", "regular"]);
export const smokingPartnerSchema = z.enum(["non_smoker_only", "no_preference"]);

export const faithPracticeSchema = z.enum([
  "not_religious",
  "spiritual_not_religious",
  "religious",
  "undisclosed",
]);
export const faithPartnerSchema = z.enum([
  "shares_my_faith",
  "open_to_different_faith",
  "no_preference",
]);

export const politicalEngagementSchema = z.enum([
  "active",
  "interested",
  "not_interested",
  "undisclosed",
]);
export const politicalPartnerSchema = z.enum([
  "shares_my_views",
  "open_to_different_views_moderate",
  "no_preference",
]);

export const relationshipStylePartnerSchema = z.enum([
  "must_be_same",
  "compatible_enough",
  "no_preference",
]);

/**
 * The smoking topic carries a conditional deep-dive: members who smoke
 * occasionally are asked whether they would quit entirely for a prospective
 * partner (product review 2026-12-26). The answer is only meaningful — and
 * only accepted — when habit is "occasional".
 */
export const smokingSchema = z
  .object({
    habit: smokingHabitSchema,
    willingToQuit: z.boolean().optional(),
    partner: smokingPartnerSchema.optional(),
  })
  .refine((s) => s.habit === "occasional" || s.willingToQuit === undefined, {
    message: "willingToQuit applies to occasional smokers only",
    path: ["willingToQuit"],
    params: { rule: "willingToQuitOccasionalOnly" },
  });

export const dealbreakersSchema = z.object({
  children: z.object({ position: childrenPositionSchema }).optional(),
  smoking: smokingSchema.optional(),
  faith: z
    .object({
      practice: faithPracticeSchema,
      partner: faithPartnerSchema.optional(),
    })
    .optional(),
  politics: z
    .object({
      engagement: politicalEngagementSchema,
      partner: politicalPartnerSchema.optional(),
    })
    .optional(),
  relationshipStyle: z.object({ requirement: relationshipStylePartnerSchema }).optional(),
});

export type Dealbreakers = z.infer<typeof dealbreakersSchema>;

// --- questionnaire (values + pace card, spec §4.2) -------------------------------

/**
 * The curated value set (~18 entries, product review 2026-12-26). Ids are
 * stable slugs; the human labels live in the web catalogues (nl/fr/en) and
 * are checked for parity by CI.
 */
export const QUESTIONNAIRE_VALUES = [
  "honesty",
  "loyalty",
  "kindness",
  "humor",
  "curiosity",
  "creativity",
  "ambition",
  "independence",
  "stability",
  "adventure",
  "family",
  "community",
  "spirituality",
  "social_justice",
  "nature",
  "open_mindedness",
  "romance",
  "wellbeing",
] as const;

/** Pick up to 5 — no ranking within the picks; they are all "yours". */
export const QUESTIONNAIRE_MAX_VALUES = 5;

export const questionnaireValuesSchema = z
  .array(z.enum(QUESTIONNAIRE_VALUES))
  .max(QUESTIONNAIRE_MAX_VALUES)
  .refine((values) => new Set(values).size === values.length, {
    message: "Values must be unique",
    params: { rule: "valuesUnique" },
  });

export const meetingPaceSchema = z.enum(["meet_soon", "chat_first", "slow"]);
export const messagingRhythmSchema = z.enum(["daily", "weekly", "depends"]);
export const dateStyleSchema = z.enum(["low_key", "proper_date", "either"]);

export const paceCardSchema = z.object({
  meetingPace: meetingPaceSchema.optional(),
  messagingRhythm: messagingRhythmSchema.optional(),
  dateStyle: dateStyleSchema.optional(),
});

export type PaceCard = z.infer<typeof paceCardSchema>;

export const questionnaireSchema = z.object({
  values: questionnaireValuesSchema.optional(),
  paceCard: paceCardSchema.optional(),
});

export type Questionnaire = z.infer<typeof questionnaireSchema>;

// --- profile (update input + stored/response shape) -------------------------------

/**
 * PUT /api/me/profile sends only the sections being saved — every field is
 * optional, and omitted fields are left untouched (the editor saves section
 * by section; spec §4.1: built up over weeks, never all at once).
 *
 * Clearing semantics are uniform: scalar fields accept `null` ("not declared
 * (yet)"); the structured `dealbreakers`/`questionnaire` are never nullable —
 * clearing one means sending the empty object `{}` (omitted topics are
 * dropped), and the service normalises a `null` attraction or `languages`
 * to the empty set `[]` (for languages, `[]` means undeclared — matching
 * then falls back to the account locale, product decision 2026-12-26). The
 * stored/wire shape is always an object/array for these, never NULL
 * (profileSchema enforces it).
 */
export const profileUpdateSchema = z
  .object({
    gender: genderSchema.optional().nullable(),
    genderNote: genderNoteSchema.optional().nullable(),
    pronouns: pronounsSchema.optional().nullable(),
    attraction: attractionSetSchema.optional().nullable(),
    languages: languagesSchema.optional().nullable(),
    intent: intentSchema.optional().nullable(),
    relationshipStyle: relationshipStyleSchema.optional().nullable(),
    birthYear: birthYearSchema.optional().nullable(),
    city: citySchema.optional().nullable(),
    bio: bioSchema.optional().nullable(),
    ageRangeMin: ageRangeMinSchema.optional().nullable(),
    ageRangeMax: ageRangeMaxSchema.optional().nullable(),
    dealbreakers: dealbreakersSchema.optional(),
    questionnaire: questionnaireSchema.optional(),
  })
  .refine((p) => p.ageRangeMin == null || p.ageRangeMax == null || p.ageRangeMin <= p.ageRangeMax, {
    message: "ageRangeMin must not exceed ageRangeMax",
    path: ["ageRangeMin"],
    params: { rule: "ageRangeOrder" },
  });

export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

/**
 * The stored profile, serialized for the wire. `null` means "not declared
 * (yet)"; an empty profile is a valid state (spec §4.1). `attraction`,
 * `languages`, `dealbreakers` and `questionnaire` are always present
 * objects/arrays once
 * a profile exists — empty rather than null where the shape is structured.
 */
export const profileSchema = z.object({
  userId: z.uuid(),
  gender: genderSchema.nullable(),
  genderNote: z.string().nullable(),
  pronouns: z.string().nullable(),
  attraction: z.array(attractionSchema),
  /** Always an array; `[]` means undeclared — matching falls back to locale. */
  languages: z.array(languageSchema),
  intent: intentSchema.nullable(),
  relationshipStyle: relationshipStyleSchema.nullable(),
  birthYear: z.number().int().nullable(),
  city: z.string().nullable(),
  bio: z.string().nullable(),
  ageRangeMin: z.number().int().nullable(),
  ageRangeMax: z.number().int().nullable(),
  dealbreakers: dealbreakersSchema,
  questionnaire: questionnaireSchema,
  updatedAt: z.iso.datetime(),
});

export type Profile = z.infer<typeof profileSchema>;
