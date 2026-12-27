import { describe, expect, it } from "@jest/globals";

import { parseArgs } from "./generate-daily-sets.js";

/**
 * The operator script's argument contract (TODO P1-3): `--day` is an ISO
 * date (YYYY-MM-DD) — the Europe/Brussels calendar day the sets are
 * generated for. Absent means "today" (resolved by the caller, not here).
 */
describe("generate-daily-sets parseArgs", () => {
  it("defaults to no explicit day (today)", () => {
    expect(parseArgs([])).toEqual({ day: null });
  });

  it("parses an explicit --day", () => {
    expect(parseArgs(["--day", "2026-12-27"])).toEqual({ day: "2026-12-27" });
  });

  it("trims whitespace around the day", () => {
    expect(parseArgs(["--day", " 2026-12-27 "])).toEqual({ day: "2026-12-27" });
  });

  it.each([
    ["not a date", "2026-13-01"],
    ["wrong format", "27-12-2026"],
    ["empty", ""],
    ["partial", "2026-12"],
  ])("rejects %s", (_name, value) => {
    expect(() => parseArgs(["--day", value])).toThrow(/ISO date/);
  });

  it("requires a value for --day", () => {
    expect(() => parseArgs(["--day"])).toThrow(/requires a value/);
  });

  it("rejects unknown arguments", () => {
    expect(() => parseArgs(["--force"])).toThrow(/Unknown argument/);
  });
});
