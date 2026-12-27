/**
 * The calendar-day boundary for matching (product decision 2026-12-26):
 * every M3 day — daily sets, the one-interest-per-day rule, closures — is
 * a Europe/Brussels calendar day, never the server's or the client's.
 *
 * `Intl.DateTimeFormat` with the IANA zone handles the CET/CEST switches;
 * the formatter is built once (it is expensive) and the result is the
 * ISO date (`en-CA` renders YYYY-MM-DD), which is exactly what the
 * `day` columns and the contracts' `z.iso.date()` expect.
 */

const FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Brussels",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The Europe/Brussels calendar day for a timestamp (defaults to now) —
 * the ISO date used by the `day` columns, the contracts' `z.iso.date()`
 * and the closure-history dates.
 */
export function brusselsDay(now: Date = new Date()): string {
  return FORMATTER.format(now);
}
