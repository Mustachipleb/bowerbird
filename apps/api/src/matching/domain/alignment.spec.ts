import type { Dealbreakers, Questionnaire } from "@bowerbird/contracts";

import { computeAlignment, explainAlignment, normalizeCity } from "./alignment.js";
import type { MemberDeclarations } from "./types.js";

/**
 * Layer-2 alignment (TODO P1-2): the band formula is deterministic and
 * documented in alignment.ts; explanations must be truthful — every bullet
 * names a concrete shared declaration, and nothing is ever a score.
 */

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

describe("computeAlignment (the documented band formula)", () => {
  it("is deterministic — same declarations in, same band out", () => {
    const a = viewer({ questionnaire: { values: ["honesty", "humor"] } as Questionnaire });
    const b = member({ questionnaire: { values: ["honesty", "curiosity"] } as Questionnaire });
    const first = computeAlignment(a, b);
    const second = computeAlignment(a, b);
    expect(first).toEqual(second);
  });

  it("scores shared values + shared intent + compatible pace, then bands", () => {
    // 3 shared values + shared intent + 1 compatible pace dimension = 5 → high.
    const rich = viewer({
      intent: "relationship",
      questionnaire: {
        values: ["honesty", "humor", "nature"],
        paceCard: { messagingRhythm: "daily" },
      } as Questionnaire,
    });
    const richTwin = member({
      intent: "relationship",
      questionnaire: {
        values: ["honesty", "humor", "nature", "extra"],
        paceCard: { messagingRhythm: "daily" },
      } as Questionnaire,
    });
    expect(computeAlignment(rich, richTwin).band).toBe("high");
    expect(computeAlignment(rich, richTwin).shared.sharedValues).toEqual([
      "honesty",
      "humor",
      "nature",
    ]);

    // 1 shared value only = 1 → low.
    const thin = viewer({ questionnaire: { values: ["honesty"] } as Questionnaire });
    const thinTwin = member({ questionnaire: { values: ["honesty"] } as Questionnaire });
    expect(computeAlignment(thin, thinTwin).band).toBe("low");

    // 2 shared values = medium; + shared intent tips to high (3)... still
    // medium until the score reaches 4 — the thresholds are exact.
    const two = viewer({ questionnaire: { values: ["honesty", "humor"] } as Questionnaire });
    const twoTwin = member({ questionnaire: { values: ["honesty", "humor"] } as Questionnaire });
    expect(computeAlignment(two, twoTwin).band).toBe("medium");
    expect(
      computeAlignment(
        viewer({
          intent: "friends",
          questionnaire: { values: ["honesty", "humor"] } as Questionnaire,
        }),
        member({
          intent: "friends",
          questionnaire: { values: ["honesty", "humor"] } as Questionnaire,
        }),
      ).band,
    ).toBe("medium"); // 2 + 1 = 3
    expect(
      computeAlignment(
        viewer({
          intent: "friends",
          questionnaire: {
            values: ["honesty", "humor", "kindness"],
            paceCard: { dateStyle: "low_key" },
          } as Questionnaire,
        }),
        member({
          intent: "friends",
          questionnaire: {
            values: ["honesty", "humor", "kindness"],
            paceCard: { dateStyle: "low_key" },
          } as Questionnaire,
        }),
      ).band,
    ).toBe("high"); // 3 + 1 + 1 = 5
  });

  it("sharedIntent is strict: open_ended vs relationship is compatible but not shared", () => {
    const alignment = computeAlignment(
      viewer({ intent: "open_ended" }),
      member({ intent: "relationship" }),
    );
    expect(alignment.shared.sharedIntent).toBe(false);
    expect(alignment.shared.intent).toBeUndefined();
    // Equal intents are shared.
    expect(
      computeAlignment(viewer({ intent: "friends" }), member({ intent: "friends" })).shared
        .sharedIntent,
    ).toBe(true);
    // One undeclared intent is never "shared".
    expect(
      computeAlignment(viewer({ intent: null }), member({ intent: "friends" })).shared.sharedIntent,
    ).toBe(false);
  });

  it("counts only declared, compatible pace dimensions", () => {
    const count = (v: MemberDeclarations, c: MemberDeclarations) =>
      computeAlignment(v, c).shared.sharedPaceCount;
    // Equal dimensions count.
    expect(
      count(
        viewer({
          questionnaire: {
            paceCard: { meetingPace: "slow", messagingRhythm: "daily" },
          } as Questionnaire,
        }),
        member({
          questionnaire: {
            paceCard: { meetingPace: "slow", messagingRhythm: "weekly" },
          } as Questionnaire,
        }),
      ),
    ).toBe(1);
    // "depends"/"either" are compatible with anything.
    expect(
      count(
        viewer({ questionnaire: { paceCard: { messagingRhythm: "depends" } } as Questionnaire }),
        member({ questionnaire: { paceCard: { messagingRhythm: "daily" } } as Questionnaire }),
      ),
    ).toBe(1);
    expect(
      count(
        viewer({ questionnaire: { paceCard: { dateStyle: "either" } } as Questionnaire }),
        member({ questionnaire: { paceCard: { dateStyle: "proper_date" } } as Questionnaire }),
      ),
    ).toBe(1);
    // meetingPace has no universal value — different values do not count.
    expect(
      count(
        viewer({ questionnaire: { paceCard: { meetingPace: "slow" } } as Questionnaire }),
        member({ questionnaire: { paceCard: { meetingPace: "meet_soon" } } as Questionnaire }),
      ),
    ).toBe(0);
    // One undeclared dimension never counts.
    expect(
      count(
        viewer({ questionnaire: { paceCard: { dateStyle: "low_key" } } as Questionnaire }),
        member({ questionnaire: {} as Questionnaire }),
      ),
    ).toBe(0);
  });

  it("values order follows the viewer's picks (deterministic params)", () => {
    const alignment = computeAlignment(
      viewer({ questionnaire: { values: ["nature", "honesty"] } as Questionnaire }),
      member({ questionnaire: { values: ["honesty", "nature"] } as Questionnaire }),
    );
    expect(alignment.shared.sharedValues).toEqual(["nature", "honesty"]);
  });
});

describe("normalizeCity (trim/case-fold/collapse — explanation metadata only)", () => {
  it("folds case, trims and collapses whitespace", () => {
    expect(normalizeCity("  Gent  ")).toBe("gent");
    expect(normalizeCity("s'-Hertogenbosch")).toBe("s'-hertogenbosch");
    expect(normalizeCity("De  Panne")).toBe("de panne");
  });
});

describe("explainAlignment (truthful bullets, never a score)", () => {
  it("lists shared intent, values, language and the city band", () => {
    const bullets = explainAlignment(
      viewer({
        intent: "relationship",
        city: "Gent",
        languages: ["nl"],
        questionnaire: { values: ["honesty", "humor"] } as Questionnaire,
      }),
      member({
        intent: "relationship",
        city: "gent",
        languages: ["nl", "fr"],
        questionnaire: { values: ["honesty", "kindness"] } as Questionnaire,
      }),
    );
    expect(bullets).toEqual([
      { key: "sharedIntent", params: { intent: "relationship" } },
      { key: "sharedValues", params: { values: ["honesty"] } },
      { key: "sharedLanguage", params: { language: "nl" } },
      { key: "sameCity", params: { city: "gent" } },
    ]);
  });

  it("claims nothing about undeclared cities (no bullet, ever)", () => {
    const bullets = explainAlignment(
      viewer({ languages: ["nl"], city: null }),
      member({ languages: ["nl"], city: "Brussel" }),
    );
    expect(bullets.map((b) => b.key)).toEqual(["sharedLanguage"]);
    const both = explainAlignment(
      viewer({ languages: ["nl"], city: "Gent" }),
      member({ languages: ["nl"], city: null }),
    );
    expect(both.map((b) => b.key)).toEqual(["sharedLanguage"]);
  });

  it("bands different declared cities as elsewhere in Belgium", () => {
    const bullets = explainAlignment(
      viewer({ languages: ["nl"], city: "Gent" }),
      member({ languages: ["nl"], city: "Luik" }),
    );
    expect(bullets.map((b) => b.key)).toContain("elsewhereInBelgium");
  });

  it("uses the locale fallback for the language bullet when undeclared", () => {
    const bullets = explainAlignment(
      viewer({ languages: [], locale: "fr" }),
      member({ languages: ["fr"] }),
    );
    expect(bullets).toContainEqual({ key: "sharedLanguage", params: { language: "fr" } });
  });

  it("never emits a score, band or ranking of any kind", () => {
    const bullets = explainAlignment(
      viewer({
        intent: "friends",
        languages: ["nl"],
        city: "Gent",
        questionnaire: { values: ["humor"] } as Questionnaire,
      }),
      member({
        intent: "friends",
        languages: ["nl"],
        city: "Gent",
        questionnaire: { values: ["humor"] } as Questionnaire,
      }),
    );
    for (const bullet of bullets) {
      expect(bullet.key).not.toMatch(/score|rank|band|percent/i);
      expect(JSON.stringify(bullet.params ?? {})).not.toMatch(/score|percent/i);
    }
  });

  it("is never empty for a language-sharing pair (daily-set min-1 holds)", () => {
    const bullets = explainAlignment(viewer({ languages: ["en"] }), member({ languages: ["en"] }));
    expect(bullets.length).toBeGreaterThanOrEqual(1);
  });
});
