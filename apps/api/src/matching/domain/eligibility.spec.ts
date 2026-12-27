import type { Dealbreakers, Intent, Questionnaire, RelationshipStyle } from "@bowerbird/contracts";

import {
  ageRangeCompatible,
  attractionCompatible,
  dealbreakersConflict,
  evaluateEligibility,
  effectiveLanguages,
  intentCompatible,
  languagesCompatible,
  styleConstraintPasses,
  styleMatrixCompatible,
  type EligibilityContext,
} from "./eligibility.js";
import type { MemberDeclarations } from "./types.js";

/**
 * Layer-1 eligibility matrix (TODO P1-2): table-driven, one row per rule.
 * The undeclared rule dominates: only positive declared conflicts exclude
 * (product decision 2026-12-26), with the age-range exception.
 */

const CONTEXT: EligibilityContext = { viewerId: "viewer-1" };
const YEAR = 2026;

function member(overrides: Partial<MemberDeclarations> = {}): MemberDeclarations {
  return {
    userId: "candidate-1",
    locale: "nl",
    gender: null,
    attraction: [],
    intent: null,
    relationshipStyle: null,
    birthYear: null,
    ageRangeMin: null,
    ageRangeMax: null,
    city: null,
    languages: [],
    questionnaire: {} as Questionnaire,
    dealbreakers: {} as Dealbreakers,
    ...overrides,
  };
}

function viewer(overrides: Partial<MemberDeclarations> = {}): MemberDeclarations {
  return member({ userId: "viewer-1", ...overrides });
}

function check(
  viewerOverrides: Partial<MemberDeclarations>,
  candidateOverrides: Partial<MemberDeclarations>,
  context: EligibilityContext = CONTEXT,
) {
  return evaluateEligibility(viewer(viewerOverrides), member(candidateOverrides), context, YEAR);
}

describe("attraction/gender compatibility (both declared, else unconstrained)", () => {
  type Row = [string, Partial<MemberDeclarations>, Partial<MemberDeclarations>, boolean];
  it.each<Row>([
    // [name, viewer, candidate, compatible]
    [
      "woman attracted to men vs man attracted to women",
      { gender: "woman", attraction: ["men"] },
      { gender: "man", attraction: ["women"] },
      true,
    ],
    [
      "woman attracted to men vs man attracted to men",
      { gender: "woman", attraction: ["men"] },
      { gender: "man", attraction: ["men"] },
      false,
    ],
    [
      "nonbinary vs attraction without nonbinary_people",
      { gender: "nonbinary" },
      { gender: "woman", attraction: ["women", "men"] },
      false,
    ],
    [
      "undisclosed gender is unconstrained",
      { gender: "undisclosed" },
      { gender: "man", attraction: ["women"] },
      true,
    ],
    [
      "null gender is unconstrained",
      { gender: null },
      { gender: "man", attraction: ["women"] },
      true,
    ],
    [
      "empty attraction set is unconstrained",
      { gender: "woman" },
      { gender: "man", attraction: [] },
      true,
    ],
    [
      "both undeclared genders pass",
      { gender: "undisclosed", attraction: [] },
      { gender: "undisclosed", attraction: [] },
      true,
    ],
    [
      "mutual: viewer's attraction set accepts the candidate's gender",
      { gender: "woman", attraction: ["men"] },
      { gender: "man", attraction: [] },
      true,
    ],
    [
      "mutual: candidate's attraction set rejects the viewer's gender",
      { gender: "man", attraction: [] },
      { attraction: ["women"] },
      false,
    ],
    [
      "empty viewer attraction is unconstrained even against a picky candidate",
      { gender: "man", attraction: [] },
      { gender: "woman", attraction: ["men"] },
      true,
    ],
  ])("%s", (_name, viewerOverrides, candidateOverrides, compatible) => {
    expect(attractionCompatible(viewer(viewerOverrides), member(candidateOverrides))).toBe(
      compatible,
    );
    const result = check(viewerOverrides, candidateOverrides);
    expect(result.eligible).toBe(compatible);
    if (!compatible) expect(result.reason).toBe("attraction");
  });
});

describe("intent compatibility (relationship↔relationship, friends↔friends, open_ended↔any)", () => {
  type Row = [string, Intent | null, Intent | null, boolean];
  it.each<Row>([
    ["relationship vs relationship", "relationship", "relationship", true],
    ["relationship vs friends", "relationship", "friends", false],
    ["friends vs friends", "friends", "friends", true],
    ["friends vs open_ended", "friends", "open_ended", true],
    ["open_ended vs relationship", "open_ended", "relationship", true],
    ["relationship vs open_ended (reversed)", "open_ended", "relationship", true],
    ["undeclared viewer", null, "relationship", true],
    ["undeclared candidate", "relationship", null, true],
    ["both undeclared", null, null, true],
  ])("%s", (_name, a, b, compatible) => {
    expect(intentCompatible(viewer({ intent: a }), member({ intent: b }))).toBe(compatible);
  });
});

describe("relationship style (base matrix + dealbreaker requirements)", () => {
  type Row = [string, RelationshipStyle | null, RelationshipStyle | null, boolean];
  it.each<Row>([
    ["monogamous vs monogamous", "monogamous", "monogamous", true],
    ["monogamous vs open", "monogamous", "open", false],
    ["monogamous vs polyamorous", "monogamous", "polyamorous", false],
    ["open vs polyamorous", "open", "polyamorous", true],
    ["open vs open", "open", "open", true],
    ["exploring vs monogamous", "exploring", "monogamous", true],
    ["exploring vs open", "exploring", "open", true],
    ["undeclared vs monogamous", null, "monogamous", true],
    ["monogamous vs undeclared", "monogamous", null, true],
  ])("base matrix: %s", (_name, a, b, compatible) => {
    expect(styleMatrixCompatible(a, b)).toBe(compatible);
    expect(styleMatrixCompatible(b, a)).toBe(compatible);
  });

  it("must_be_same requires equal declared styles (undeclared passes)", () => {
    expect(styleConstraintPasses("must_be_same", "monogamous", "monogamous")).toBe(true);
    expect(styleConstraintPasses("must_be_same", "monogamous", "open")).toBe(false);
    expect(styleConstraintPasses("must_be_same", "open", "polyamorous")).toBe(false);
    // The undeclared rule: an undeclared style on either side passes.
    expect(styleConstraintPasses("must_be_same", "monogamous", null)).toBe(true);
    expect(styleConstraintPasses("must_be_same", null, "open")).toBe(true);
  });

  it("no_preference removes the constraint entirely; compatible_enough keeps the base matrix", () => {
    expect(styleConstraintPasses("no_preference", "monogamous", "open")).toBe(true);
    expect(styleConstraintPasses("compatible_enough", "monogamous", "open")).toBe(false);
    expect(styleConstraintPasses("compatible_enough", "open", "polyamorous")).toBe(true);
    // No declared requirement at all: the base matrix applies.
    expect(styleConstraintPasses(undefined, "monogamous", "open")).toBe(false);
    expect(styleConstraintPasses(undefined, "exploring", "monogamous")).toBe(true);
  });

  it("the requirement runs in both directions (mutual)", () => {
    const v = viewer({
      relationshipStyle: "monogamous",
      dealbreakers: { relationshipStyle: { requirement: "no_preference" } },
    });
    const c = member({
      relationshipStyle: "open",
      dealbreakers: { relationshipStyle: { requirement: "must_be_same" } },
    });
    // Viewer says no_preference (fine with open), candidate says
    // must_be_same (monogamous ≠ open) → the candidate's constraint rejects.
    expect(evaluateEligibility(v, c, CONTEXT, YEAR).eligible).toBe(false);
  });
});

describe("dealbreakers (only positive declared conflicts exclude)", () => {
  it("children: want vs dont_want is the only conflict", () => {
    const db = (position: "want" | "dont_want" | "unsure"): Dealbreakers => ({
      children: { position },
    });
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("want") }),
        member({ dealbreakers: db("dont_want") }),
      ),
    ).toBe("children");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("dont_want") }),
        member({ dealbreakers: db("want") }),
      ),
    ).toBe("children");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("want") }),
        member({ dealbreakers: db("want") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("unsure") }),
        member({ dealbreakers: db("dont_want") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("dont_want") }),
        member({ dealbreakers: db("unsure") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(viewer({ dealbreakers: {} }), member({ dealbreakers: db("dont_want") })),
    ).toBeNull();
  });

  it("smoking: non_smoker_only rejects declared occasional/regular habits", () => {
    const db = (
      partner: "non_smoker_only" | "no_preference",
      habit?: "non_smoker" | "occasional" | "regular",
    ): Dealbreakers => ({
      smoking: { habit: habit ?? "non_smoker", partner },
    });
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("non_smoker_only") }),
        member({ dealbreakers: db("no_preference", "occasional") }),
      ),
    ).toBe("smoking");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("non_smoker_only") }),
        member({ dealbreakers: db("no_preference", "regular") }),
      ),
    ).toBe("smoking");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("non_smoker_only") }),
        member({ dealbreakers: db("no_preference", "non_smoker") }),
      ),
    ).toBeNull();
    // willingToQuit is never a hard filter.
    const quitting: Dealbreakers = { smoking: { habit: "occasional", willingToQuit: true } };
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("non_smoker_only") }),
        member({ dealbreakers: quitting }),
      ),
    ).toBe("smoking");
    // Reverse direction: the candidate's requirement rejects the viewer's
    // declared regular habit.
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("no_preference", "regular") }),
        member({ dealbreakers: db("non_smoker_only") }),
      ),
    ).toBe("smoking");
  });

  it("faith: shares_my_faith rejects a declared, different practice (undisclosed = unknown)", () => {
    const db = (practice: string, partner?: string): Dealbreakers => ({
      faith: {
        practice: practice as never,
        ...(partner !== undefined ? { partner: partner as never } : {}),
      },
    });
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("religious", "shares_my_faith") }),
        member({ dealbreakers: db("spiritual_not_religious") }),
      ),
    ).toBe("faith");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("religious", "shares_my_faith") }),
        member({ dealbreakers: db("religious") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("religious", "shares_my_faith") }),
        member({ dealbreakers: db("undisclosed") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("undisclosed", "shares_my_faith") }),
        member({ dealbreakers: db("religious") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("religious", "open_to_different_faith") }),
        member({ dealbreakers: db("spiritual_not_religious") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("religious", "no_preference") }),
        member({ dealbreakers: db("spiritual_not_religious") }),
      ),
    ).toBeNull();
  });

  it("politics: shares_my_views rejects a declared, different engagement", () => {
    const db = (engagement: string, partner?: string): Dealbreakers => ({
      politics: {
        engagement: engagement as never,
        ...(partner !== undefined ? { partner: partner as never } : {}),
      },
    });
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("active", "shares_my_views") }),
        member({ dealbreakers: db("not_interested") }),
      ),
    ).toBe("politics");
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("active", "shares_my_views") }),
        member({ dealbreakers: db("active") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("active", "shares_my_views") }),
        member({ dealbreakers: db("undisclosed") }),
      ),
    ).toBeNull();
    expect(
      dealbreakersConflict(
        viewer({ dealbreakers: db("active", "open_to_different_views_moderate") }),
        member({ dealbreakers: db("not_interested") }),
      ),
    ).toBeNull();
  });
});

describe("age ranges (declared range rejects only known birth years outside it)", () => {
  it("applies the exception: unknown birth year passes", () => {
    expect(
      ageRangeCompatible(
        viewer({ ageRangeMin: 30, ageRangeMax: 45 }),
        member({ birthYear: null }),
        YEAR,
      ),
    ).toBe(true);
  });

  it("rejects known birth years outside the range, in both directions", () => {
    // 2026 - 1980 = 46 → above max 45.
    expect(
      ageRangeCompatible(
        viewer({ ageRangeMin: 30, ageRangeMax: 45 }),
        member({ birthYear: 1980 }),
        YEAR,
      ),
    ).toBe(false);
    // 2026 - 2000 = 26 → below min 30.
    expect(
      ageRangeCompatible(
        viewer({ ageRangeMin: 30, ageRangeMax: 45 }),
        member({ birthYear: 2000 }),
        YEAR,
      ),
    ).toBe(false);
    expect(
      ageRangeCompatible(
        viewer({ ageRangeMin: 30, ageRangeMax: 45 }),
        member({ birthYear: 1990 }),
        YEAR,
      ),
    ).toBe(true);
    // Reversed: the candidate's range rejects the viewer's known birth year.
    expect(
      ageRangeCompatible(
        viewer({ birthYear: 1980 }),
        member({ ageRangeMin: 30, ageRangeMax: 45 }),
        YEAR,
      ),
    ).toBe(false);
    // A single bound works alone.
    expect(ageRangeCompatible(viewer({ ageRangeMin: 30 }), member({ birthYear: 2000 }), YEAR)).toBe(
      false,
    );
    expect(ageRangeCompatible(viewer({ ageRangeMax: 45 }), member({ birthYear: 1980 }), YEAR)).toBe(
      false,
    );
  });
});

describe("languages (declared, else locale fallback; at least one shared)", () => {
  it("effectiveLanguages falls back to the locale when undeclared", () => {
    expect(effectiveLanguages(member({ languages: [], locale: "fr" }))).toEqual(["fr"]);
    expect(effectiveLanguages(member({ languages: ["nl", "en"], locale: "fr" }))).toEqual([
      "nl",
      "en",
    ]);
  });

  it("requires at least one mutually shared language", () => {
    expect(
      languagesCompatible(member({ languages: ["nl"] }), member({ languages: ["nl", "fr"] })),
    ).toBe(true);
    expect(languagesCompatible(member({ languages: ["nl"] }), member({ languages: ["fr"] }))).toBe(
      false,
    );
    // Locale fallback meets a declared language.
    expect(
      languagesCompatible(member({ languages: [], locale: "en" }), member({ languages: ["en"] })),
    ).toBe(true);
    expect(
      languagesCompatible(member({ languages: [], locale: "nl" }), member({ languages: ["fr"] })),
    ).toBe(false);
  });
});

describe("evaluateEligibility (the full mutual filter)", () => {
  it("rejects self, blocked, matched and already-expressed candidates", () => {
    expect(evaluateEligibility(viewer(), viewer(), CONTEXT, YEAR).reason).toBe("self");
    expect(
      evaluateEligibility(
        viewer(),
        member(),
        { ...CONTEXT, blocked: new Set(["candidate-1"]) },
        YEAR,
      ).reason,
    ).toBe("blocked");
    expect(
      evaluateEligibility(
        viewer(),
        member(),
        { ...CONTEXT, matched: new Set(["candidate-1"]) },
        YEAR,
      ).reason,
    ).toBe("matched");
    expect(
      evaluateEligibility(
        viewer(),
        member(),
        { ...CONTEXT, expressedInterestIn: new Set(["candidate-1"]) },
        YEAR,
      ).reason,
    ).toBe("interest_expressed");
  });

  it("the safety gate can reject even when the context sets are empty (M5 wiring point)", () => {
    const gate = { isBlocked: () => true, isMatched: () => false };
    expect(evaluateEligibility(viewer(), member(), CONTEXT, YEAR, gate).reason).toBe("blocked");
    const matchedGate = { isBlocked: () => false, isMatched: () => true };
    expect(evaluateEligibility(viewer(), member(), CONTEXT, YEAR, matchedGate).reason).toBe(
      "matched",
    );
  });

  it("an undeclared candidate passes everything (the undeclared rule)", () => {
    const bareViewer = viewer();
    const bareCandidate = member();
    expect(evaluateEligibility(bareViewer, bareCandidate, CONTEXT, YEAR).eligible).toBe(true);
  });

  it("reports the first failing check in deterministic order", () => {
    // Attraction fails first, even though intent would also fail.
    const result = check(
      { gender: "woman", attraction: ["men"], intent: "relationship" },
      { gender: "man", attraction: ["men"], intent: "friends" },
    );
    expect(result.reason).toBe("attraction");
  });
});
