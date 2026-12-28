/**
 * Quiet hours (character pass P6-8, TODO P6-8): the courtesy delivery
 * window for opt-in notifications — 22:00 to 08:00, Europe/Brussels
 * (the national beta's timezone; a product decision, not a user-facing
 * setting — the member chooses only whether the window applies).
 *
 * Scope is hard-limited by design: the window holds ONLY the two opt-in
 * courtesy events (new match, new message — email + push). Magic links,
 * passkey notices and every other auth/security email go through their
 * own path and are NEVER consulted here — quiet hours are a courtesy,
 * never a delay lever on security.
 *
 * The window is evaluated against Brussels wall-clock time via Intl
 * (DST-correct: the zone rule, not a fixed offset, decides).
 */

/** The quiet window, Brussels wall-clock hours: from 22:00 (inclusive)
 *  to 08:00 (exclusive) — 22:00 itself is already quiet. */
export const QUIET_HOURS_START_HOUR = 22;
export const QUIET_HOURS_END_HOUR = 8;
export const QUIET_HOURS_TZ = "Europe/Brussels";

const HOUR_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: QUIET_HOURS_TZ,
  hour: "numeric",
  hourCycle: "h23",
});

/** The Brussels wall-clock hour (0–23) at an instant. */
export function brusselsHour(at: Date): number {
  return Number(HOUR_FORMAT.format(at));
}

/** Whether an instant falls inside the quiet window (22:00–08:00 Brussels). */
export function isInQuietHours(at: Date): boolean {
  const hour = brusselsHour(at);
  return hour >= QUIET_HOURS_START_HOUR || hour < QUIET_HOURS_END_HOUR;
}

/**
 * When a held notification should be delivered: `at` itself when outside
 * the window, otherwise the next 08:00 Brussels. DST is handled by
 * checking wall-clock hours against candidate instants (the same Intl
 * rule), stepping in 15-minute increments — bounded by one day plus an
 * hour, so at most ~96 cheap checks.
 */
export function nextDeliveryTime(at: Date): Date {
  if (!isInQuietHours(at)) return at;
  const STEP_MS = 15 * 60_000;
  for (let candidate = new Date(at.getTime() + STEP_MS); ; candidate = new Date(candidate.getTime() + STEP_MS)) {
    if (brusselsHour(candidate) === QUIET_HOURS_END_HOUR) return candidate;
    if (candidate.getTime() - at.getTime() > 25 * 60 * 60_000) {
      // Unreachable in practice (the window is 10 h wide); stay total.
      return candidate;
    }
  }
}