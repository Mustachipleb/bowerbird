import { INTEREST_TTL_DAYS } from "@bowerbird/contracts";

import { canExpressInterestToday, expiryFor, formsMatch, interestState } from "./interests.js";

/**
 * Interest-round rules (TODO P1-2): yes only, one per day, 7-day pending
 * window, silent mutual match, neutral closure. The DB carries the hard
 * guarantees (unique from+day); these are the derivable semantics the API
 * transaction (P1-3) enforces.
 */

describe("expiryFor (the 7-day pending window)", () => {
  it("expires exactly INTEREST_TTL_DAYS after creation", () => {
    const created = new Date("2026-12-27T04:00:00Z");
    expect(expiryFor(created).toISOString()).toBe("2027-01-03T04:00:00.000Z");
    expect(INTEREST_TTL_DAYS).toBe(7);
  });

  it("accepts a configured TTL (the constant is configurable, TODO P1-3)", () => {
    const created = new Date("2026-12-27T04:00:00Z");
    expect(expiryFor(created, 10).getTime() - created.getTime()).toBe(10 * 86_400_000);
  });
});

describe("interestState (pending / matched / closed)", () => {
  const now = new Date("2026-12-27T12:00:00Z");

  it("a future expiry with no match is pending", () => {
    expect(interestState({ matchId: null, expiresAt: new Date("2026-12-28T00:00:00Z") }, now)).toBe(
      "pending",
    );
  });

  it("a past expiry with no match is closed — neutral, sender-only", () => {
    expect(interestState({ matchId: null, expiresAt: new Date("2026-12-20T00:00:00Z") }, now)).toBe(
      "closed",
    );
  });

  it("a match link wins regardless of expiry (matched rounds stay matched)", () => {
    expect(interestState({ matchId: "m1", expiresAt: new Date("2026-12-20T00:00:00Z") }, now)).toBe(
      "matched",
    );
  });
});

describe("canExpressInterestToday (one outgoing interest per day)", () => {
  it("allows the first interest of the day", () => {
    expect(
      canExpressInterestToday({ alreadySentToday: false, alreadyInterestedInCandidate: false }),
    ).toBe(true);
  });

  it("blocks a second outgoing interest the same day", () => {
    expect(
      canExpressInterestToday({ alreadySentToday: true, alreadyInterestedInCandidate: false }),
    ).toBe(false);
  });

  it("blocks re-interested in a candidate already said yes to", () => {
    expect(
      canExpressInterestToday({ alreadySentToday: false, alreadyInterestedInCandidate: true }),
    ).toBe(false);
  });
});

describe("formsMatch (silent bilateral opt-in)", () => {
  it("a reciprocal yes while pending forms the match", () => {
    expect(formsMatch(true, true)).toBe(true);
  });

  it("no match without reciprocity, and no match once the round closed", () => {
    expect(formsMatch(true, false)).toBe(false);
    expect(formsMatch(false, true)).toBe(false);
  });
});
