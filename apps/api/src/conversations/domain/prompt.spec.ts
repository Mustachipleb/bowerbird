import type { Dealbreakers, Questionnaire } from "@bowerbird/contracts";
import { describe, expect, it } from "@jest/globals";

import { chooseSharedPrompt } from "./prompt.js";
import type { MemberDeclarations } from "../../matching/domain/types.js";

/**
 * The shared conversation prompt (M4, spec §4.5): deterministic selection
 * from shared declarations — the same inputs as the introduction why
 * bullets, so a prompt always says exactly what the pair declared. No
 * scoring, no randomness, never invented declarations.
 */

function member(overrides: Partial<MemberDeclarations> = {}): MemberDeclarations {
  return {
    userId: "member-1",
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
    questionnaire: {},
    dealbreakers: {} as Dealbreakers,
    ...overrides,
  };
}

function viewer(overrides: Partial<MemberDeclarations> = {}): MemberDeclarations {
  return member({ userId: "viewer-1", ...overrides });
}

describe("chooseSharedPrompt (the opener scaffold)", () => {
  it("prefers the shared intent when both declared the same one", () => {
    const prompt = chooseSharedPrompt(
      viewer({ intent: "relationship", questionnaire: { values: ["honesty"] } as Questionnaire }),
      member({ intent: "relationship", questionnaire: { values: ["honesty"] } as Questionnaire }),
    );
    expect(prompt).toEqual({ key: "sharedIntent", params: { intent: "relationship" } });
  });

  it("falls back to shared values when the intent differs or is undeclared", () => {
    const prompt = chooseSharedPrompt(
      viewer({
        intent: "relationship",
        questionnaire: { values: ["honesty", "nature"] } as Questionnaire,
      }),
      member({
        intent: "friends",
        questionnaire: { values: ["nature", "humor"] } as Questionnaire,
      }),
    );
    // Only "nature" is shared — the intersection order follows the viewer's picks.
    expect(prompt).toEqual({ key: "sharedValues", params: { values: ["nature"] } });
  });

  it("falls back to the shared language (locale fallback counts) when nothing else is shared", () => {
    const prompt = chooseSharedPrompt(
      viewer({ languages: ["nl", "fr"] }),
      member({ languages: ["fr", "en"] }),
    );
    expect(prompt).toEqual({ key: "sharedLanguage", params: { language: "fr" } });
  });

  it("counts the account locale as a declared language (matching fallback)", () => {
    // Neither declared languages — locale fallback (nl) still gives a prompt.
    const prompt = chooseSharedPrompt(viewer({ locale: "nl" }), member({ locale: "nl" }));
    expect(prompt).toEqual({ key: "sharedLanguage", params: { language: "nl" } });
  });

  it("returns null when nothing at all is shared — never invents a declaration", () => {
    const prompt = chooseSharedPrompt(viewer({ locale: "en" }), member({ locale: "fr" }));
    expect(prompt).toBeNull();
  });

  it("is deterministic — same declarations, same prompt", () => {
    const a = viewer({
      intent: "open_ended",
      questionnaire: { values: ["humor", "curiosity"] } as Questionnaire,
    });
    const b = member({
      intent: "open_ended",
      questionnaire: { values: ["curiosity"] } as Questionnaire,
    });
    expect(chooseSharedPrompt(a, b)).toEqual(chooseSharedPrompt(a, b));
  });

  it("is symmetric in content — both directions name the same shared declarations", () => {
    // The viewer's pick order decides the values order; both directions agree
    // on the *set* of shared declarations (the prompt is about the pair).
    const a = viewer({ questionnaire: { values: ["honesty", "nature"] } as Questionnaire });
    const b = member({ questionnaire: { values: ["nature", "honesty"] } as Questionnaire });
    const forward = chooseSharedPrompt(a, b);
    const backward = chooseSharedPrompt(b, a);
    expect(forward?.params?.values).toEqual(["honesty", "nature"]);
    expect(backward?.params?.values).toEqual(["nature", "honesty"]);
  });
});
