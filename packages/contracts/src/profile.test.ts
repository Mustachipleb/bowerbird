import { describe, expect, it } from "vitest";

import {
  QUESTIONNAIRE_MAX_VALUES,
  QUESTIONNAIRE_VALUES,
  dealbreakersSchema,
  languageSchema,
  languagesSchema,
  profileSchema,
  profileUpdateSchema,
  questionnaireSchema,
} from "./profile.js";

describe("profileUpdateSchema (the bower, spec §4.1/§4.2)", () => {
  it("accepts an empty update — the profile is optional and unscored", () => {
    expect(profileUpdateSchema.parse({})).toEqual({});
  });

  it("accepts a complete declaration", () => {
    const full = {
      gender: "nonbinary" as const,
      genderNote: "agender",
      pronouns: "they/them",
      attraction: ["women", "men", "nonbinary_people"] as Array<
        "women" | "men" | "nonbinary_people"
      >,
      languages: ["nl", "fr"] as Array<"nl" | "fr">,
      intent: "open_ended" as const,
      relationshipStyle: "exploring" as const,
      birthYear: 1995,
      city: "Gent",
      bio: "Built up over weeks.",
      ageRangeMin: 28,
      ageRangeMax: 45,
      dealbreakers: {
        children: { position: "unsure" as const },
        smoking: { habit: "occasional" as const, willingToQuit: true },
        faith: { practice: "spiritual_not_religious" as const },
        politics: { engagement: "interested" as const },
        relationshipStyle: { requirement: "compatible_enough" as const },
      },
      questionnaire: {
        values: ["honesty", "humor"] as Array<(typeof QUESTIONNAIRE_VALUES)[number]>,
        paceCard: { meetingPace: "chat_first" as const, dateStyle: "low_key" as const },
      },
    };
    expect(profileUpdateSchema.parse(full)).toEqual(full);
  });

  it("rejects unknown enums (gender buckets, attraction, intent)", () => {
    for (const bad of [
      { gender: "other" },
      { attraction: ["everyone"] },
      { intent: "situationship" },
      { relationshipStyle: "it's complicated" },
    ]) {
      expect(profileUpdateSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("dedupes the attraction set", () => {
    expect(profileUpdateSchema.safeParse({ attraction: ["women", "women"] }).success).toBe(false);
  });

  it("accepts spoken languages as a unique non-empty subset of nl/fr/en", () => {
    // Declared-only matching input: 1–3 unique languages, or null.
    expect(languagesSchema.parse(["nl"])).toEqual(["nl"]);
    expect(languagesSchema.parse(["nl", "fr", "en"])).toEqual(["nl", "fr", "en"]);
    expect(profileUpdateSchema.parse({ languages: ["fr", "en"] }).languages).toEqual(["fr", "en"]);
    // null clears the declaration — matching then falls back to the locale.
    expect(profileUpdateSchema.parse({ languages: null }).languages).toBeNull();
    // An empty list is NOT valid (undeclared means null, never []).
    expect(languagesSchema.safeParse([]).success).toBe(false);
    // Duplicates and unknown languages are rejected, with a stable rule param.
    const dup = languagesSchema.safeParse(["nl", "nl"]);
    expect(dup.success).toBe(false);
    if (!dup.success) {
      const issue = dup.error.issues[0];
      expect((issue.params as { rule?: string } | undefined)?.rule).toBe("languagesUnique");
    }
    expect(languagesSchema.safeParse(["de"]).success).toBe(false);
    expect(languagesSchema.safeParse(["nl", "fr", "en", "nl"].slice(0, 3)).success).toBe(true);
    expect(languagesSchema.safeParse(["nl", "fr", "en", "nl"]).success).toBe(false);
    expect(languagesSchema.safeParse(["nl", "nl", "nl"]).success).toBe(false);
  });

  it("exposes the language enum as the three product languages", () => {
    expect(languageSchema.options).toEqual(["nl", "fr", "en"]);
  });

  it("enforces the age-range ordering", () => {
    expect(profileUpdateSchema.safeParse({ ageRangeMin: 45, ageRangeMax: 28 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ ageRangeMin: 28, ageRangeMax: 45 }).success).toBe(true);
    // Each bound alone is fine.
    expect(profileUpdateSchema.safeParse({ ageRangeMin: 18 }).success).toBe(true);
  });

  it("keeps birth years at 18+ only", () => {
    const thisYear = new Date().getFullYear();
    expect(profileUpdateSchema.safeParse({ birthYear: thisYear - 18 }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ birthYear: thisYear - 17 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ birthYear: "twenty" }).success).toBe(false);
  });

  it("flags the birth-year bound with a stable rule, evaluated per parse (audit F6)", () => {
    const thisYear = new Date().getFullYear();
    const result = profileUpdateSchema.safeParse({ birthYear: thisYear - 17 });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues[0];
      expect(issue.code).toBe("custom");
      expect((issue.params as { rule?: string } | undefined)?.rule).toBe("birthYearAdult");
    }
    // The bound follows the current year at parse time — not a value baked
    // into the schema once at import.
    expect(profileUpdateSchema.safeParse({ birthYear: thisYear - 18 }).success).toBe(true);
  });

  it("trims the coarse city and the free-text identity fields", () => {
    const parsed = profileUpdateSchema.parse({ city: "  Gent  ", pronouns: " she/her " });
    expect(parsed.city).toBe("Gent");
    expect(parsed.pronouns).toBe("she/her");
  });

  it("caps the bio", () => {
    expect(profileUpdateSchema.safeParse({ bio: "x".repeat(2001) }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ bio: "x".repeat(2000) }).success).toBe(true);
  });
});

describe("dealbreakers (structured boundaries, spec §4.2)", () => {
  it("accepts an empty set", () => {
    expect(dealbreakersSchema.parse({})).toEqual({});
  });

  it("accepts the reviewed topic shapes", () => {
    const db = dealbreakersSchema.parse({
      children: { position: "dont_want" },
      smoking: { habit: "occasional", willingToQuit: false, partner: "no_preference" },
      faith: { practice: "religious", partner: "shares_my_faith" },
      politics: { engagement: "active", partner: "open_to_different_views_moderate" },
      relationshipStyle: { requirement: "must_be_same" },
    });
    expect(db.smoking?.willingToQuit).toBe(false);
  });

  it("only accepts the quit-entirely deep-dive for occasional smokers", () => {
    expect(
      dealbreakersSchema.safeParse({ smoking: { habit: "non_smoker", willingToQuit: true } })
        .success,
    ).toBe(false);
    expect(
      dealbreakersSchema.safeParse({ smoking: { habit: "regular", willingToQuit: false } }).success,
    ).toBe(false);
    expect(
      dealbreakersSchema.safeParse({ smoking: { habit: "occasional", willingToQuit: true } })
        .success,
    ).toBe(true);
    expect(dealbreakersSchema.safeParse({ smoking: { habit: "occasional" } }).success).toBe(true);
  });

  it("rejects unknown topic positions", () => {
    expect(dealbreakersSchema.safeParse({ children: { position: "maybe" } }).success).toBe(false);
    expect(
      dealbreakersSchema.safeParse({ faith: { practice: "catholic", partner: "no_preference" } })
        .success,
    ).toBe(false);
    expect(
      dealbreakersSchema.safeParse({
        politics: { engagement: "active", partner: "extremes_ok" },
      }).success,
    ).toBe(false);
  });
});

describe("questionnaire (declarations, never a scored quiz — spec §4.2)", () => {
  it("accepts an empty questionnaire", () => {
    expect(questionnaireSchema.parse({})).toEqual({});
  });

  it("caps the value picks at five and dedupes them", () => {
    const five = QUESTIONNAIRE_VALUES.slice(0, 5);
    expect(questionnaireSchema.safeParse({ values: five }).success).toBe(true);
    expect(questionnaireSchema.safeParse({ values: [...five, "nature"] }).success).toBe(false);
    expect(questionnaireSchema.safeParse({ values: ["honesty", "honesty"] }).success).toBe(false);
    expect(questionnaireSchema.safeParse({ values: ["kind_of_honest"] }).success).toBe(false);
  });

  it("exposes the cap as a shared constant (single source for API + web)", () => {
    expect(QUESTIONNAIRE_MAX_VALUES).toBe(5);
    const max = QUESTIONNAIRE_VALUES.slice(0, QUESTIONNAIRE_MAX_VALUES);
    expect(questionnaireSchema.safeParse({ values: max }).success).toBe(true);
    expect(questionnaireSchema.safeParse({ values: [...max, "nature"] }).success).toBe(false);
  });

  it("accepts the pace card dimensions independently", () => {
    expect(
      questionnaireSchema.parse({ paceCard: { meetingPace: "slow" } }).paceCard?.meetingPace,
    ).toBe("slow");
    expect(questionnaireSchema.safeParse({ paceCard: { dateStyle: "coffee" } }).success).toBe(
      false,
    );
  });
});

describe("profileSchema (stored shape on the wire)", () => {
  const empty = {
    userId: "00000000-0000-0000-0000-000000000000",
    gender: null,
    genderNote: null,
    pronouns: null,
    attraction: [],
    languages: [],
    intent: null,
    relationshipStyle: null,
    birthYear: null,
    city: null,
    bio: null,
    ageRangeMin: null,
    ageRangeMax: null,
    dealbreakers: {},
    questionnaire: {},
    updatedAt: "2026-12-26T20:00:00.000Z",
  };

  it("an empty profile is valid — no completeness pressure (spec §4.1)", () => {
    expect(profileSchema.parse(empty)).toEqual(empty);
  });

  it("carries the structured fields as objects/arrays, never null", () => {
    const parsed = profileSchema.parse(empty);
    expect(parsed.attraction).toEqual([]);
    expect(parsed.languages).toEqual([]);
    expect(parsed.dealbreakers).toEqual({});
    expect(parsed.questionnaire).toEqual({});
  });

  it("requires languages on the wire — [] means undeclared, never missing", () => {
    const { languages: _ignored, ...withoutLanguages } = empty;
    expect(profileSchema.safeParse(withoutLanguages).success).toBe(false);
    expect(profileSchema.safeParse({ ...empty, languages: null }).success).toBe(false);
    expect(profileSchema.safeParse({ ...empty, languages: ["nl"] }).success).toBe(true);
  });

  it("rejects a missing updatedAt or a non-uuid user", () => {
    const { updatedAt: _ignored, ...withoutUpdated } = empty;
    expect(profileSchema.safeParse(withoutUpdated).success).toBe(false);
    expect(profileSchema.safeParse({ ...empty, userId: "not-a-uuid" }).success).toBe(false);
  });
});
