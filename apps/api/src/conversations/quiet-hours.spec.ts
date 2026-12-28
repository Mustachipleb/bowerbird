import { describe, expect, it } from "@jest/globals";

import {
  QUIET_HOURS_END_HOUR,
  QUIET_HOURS_START_HOUR,
  brusselsHour,
  isInQuietHours,
  nextDeliveryTime,
} from "./quiet-hours.js";

/**
 * Quiet hours (character pass P6-8): the window is 22:00–08:00 Brussels
 * wall-clock (DST-correct via the Intl zone rule), and delivery resumes
 * at the next 08:00. These are the pure window-logic tests the P6-8
 * acceptance asks for; the wiring (only the two opt-in courtesy events,
 * never auth/security mail) is structural — see conversations.service.
 */

/** A Date constructed from Brussels wall-clock time on a given day. */
function brussels(year: number, month: number, day: number, hour: number, minute = 0): Date {
  // The zone is UTC+1 (winter) or UTC+2 (summer); probe both offsets and
  // keep the instant whose Brussels hour matches.
  for (const offsetHours of [1, 2]) {
    const candidate = new Date(
      Date.UTC(year, month - 1, day, hour - offsetHours, minute),
    );
    if (brusselsHour(candidate) === hour) return candidate;
  }
  throw new Error(`no instant found for Brussels ${year}-${month}-${day} ${hour}:${minute}`);
}

describe("quiet hours (pure window logic — P6-8)", () => {
  it("reads the Brussels hour correctly across the DST boundary", () => {
    // Winter (CET, UTC+1) and summer (CEST, UTC+2).
    expect(brusselsHour(brussels(2026, 12, 27, 10))).toBe(10);
    expect(brusselsHour(brussels(2026, 6, 27, 10))).toBe(10);
  });

  it("is quiet from 22:00 Brussels until 08:00 (exclusive)", () => {
    expect(isInQuietHours(brussels(2026, 12, 27, 21, 59))).toBe(false);
    expect(isInQuietHours(brussels(2026, 12, 27, 22, 0))).toBe(true);
    expect(isInQuietHours(brussels(2026, 12, 27, 23, 30))).toBe(true);
    expect(isInQuietHours(brussels(2026, 12, 28, 3, 0))).toBe(true);
    expect(isInQuietHours(brussels(2026, 12, 28, 7, 59))).toBe(true);
    expect(isInQuietHours(brussels(2026, 12, 28, 8, 0))).toBe(false);
    expect(isInQuietHours(brussels(2026, 12, 28, 12, 0))).toBe(false);
    // Summer too — the zone rule, not a fixed offset.
    expect(isInQuietHours(brussels(2026, 6, 27, 22, 0))).toBe(true);
    expect(isInQuietHours(brussels(2026, 6, 28, 8, 0))).toBe(false);
  });

  it("delivers immediately outside the window", () => {
    const noon = brussels(2026, 12, 28, 12, 0);
    expect(nextDeliveryTime(noon)).toEqual(noon);
  });

  it("holds inside the window and resumes at the next 08:00 Brussels", () => {
    const late = brussels(2026, 12, 27, 23, 0);
    const delivered = nextDeliveryTime(late);
    expect(isInQuietHours(delivered)).toBe(false);
    // The next Brussels 08:00 is the following morning (±1h DST slack).
    const deltaHours = (delivered.getTime() - late.getTime()) / 3_600_000;
    expect(deltaHours).toBeGreaterThanOrEqual(8);
    expect(deltaHours).toBeLessThanOrEqual(10);
    // And it lands on a wall-clock 08:00 — the format, not the arithmetic.
    const hourFmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Brussels",
      hour: "numeric",
      hourCycle: "h23",
    });
    expect(Number(hourFmt.format(delivered))).toBe(QUIET_HOURS_END_HOUR);
  });

  it("the window constant matches the copy promised to members (22:00–08:00)", () => {
    expect(QUIET_HOURS_START_HOUR).toBe(22);
    expect(QUIET_HOURS_END_HOUR).toBe(8);
  });
});