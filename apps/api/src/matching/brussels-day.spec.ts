import { describe, expect, it } from "@jest/globals";

import { brusselsDay } from "./brussels-day.js";

/**
 * The Europe/Brussels calendar-day boundary (product decision 2026-12-26):
 * every M3 day — daily sets, the one-interest-per-day rule, closures — is a
 * Brussels day, never the server's or the client's. DST switches (CET/CEST)
 * must not shift the day.
 */
describe("brusselsDay", () => {
  it("renders the Brussels calendar day as YYYY-MM-DD", () => {
    // 2026-12-27T03:30:00Z = 04:30 Brussels (CET, UTC+1) — same day.
    expect(brusselsDay(new Date("2026-12-27T03:30:00Z"))).toBe("2026-12-27");
  });

  it("rolls the day at Brussels midnight, not UTC midnight", () => {
    // 2026-12-27T23:30:00Z = 2026-12-28T00:30 Brussels — the Brussels day
    // has already rolled over even though the UTC day has not.
    expect(brusselsDay(new Date("2026-12-27T23:30:00Z"))).toBe("2026-12-28");
    // 2026-12-27T22:30:00Z = 23:30 Brussels — still the 27th.
    expect(brusselsDay(new Date("2026-12-27T22:30:00Z"))).toBe("2026-12-27");
  });

  it("follows the CET/CEST switch (summer = UTC+2)", () => {
    // Last Sunday of March 2026 = 2026-03-29; the spring switch happens at
    // 01:00 UTC (02:00 CET → 03:00 CEST).
    expect(brusselsDay(new Date("2026-03-29T00:30:00Z"))).toBe("2026-03-29");
    // 2026-10-25T00:30:00Z is still before the 01:00 UTC autumn switch
    // (03:00 CEST → 02:00 CET): 02:30 CEST, same day.
    expect(brusselsDay(new Date("2026-10-25T00:30:00Z"))).toBe("2026-10-25");
    // A summer evening: 2026-07-15T21:30:00Z = 23:30 CEST — same day.
    expect(brusselsDay(new Date("2026-07-15T21:30:00Z"))).toBe("2026-07-15");
    // 2026-07-15T22:30:00Z = 2026-07-16T00:30 CEST — rolled over.
    expect(brusselsDay(new Date("2026-07-15T22:30:00Z"))).toBe("2026-07-16");
  });

  it("is deterministic for the same instant", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    expect(brusselsDay(now)).toBe(brusselsDay(new Date(now)));
  });
});
