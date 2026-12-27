import type { AlignmentBand } from "./alignment.js";
import type { CandidateExposure } from "./types.js";

/**
 * Fair-exposure scheduling (spec §5, product decision 2026-12-26): every
 * eligible member is scheduled into daily sets roughly evenly.
 *
 * Properties the scheduler guarantees (TODO P1-2 tests assert each):
 * - **Under-shown first**: candidates with fewer all-time introductions
 *   come before more-shown ones.
 * - **New members prioritised**: a candidate never shown before sorts
 *   before everyone with exposure (same rule — zero is the minimum).
 * - **No repeats while unseen exist**: a candidate shown within the
 *   recently-shown window is only scheduled when no never-shown eligible
 *   candidate is left to fill the set.
 * - **Seeded deterministic randomisation within alignment bands**: ties
 *   (same exposure tier, same band) are shuffled with a PRNG seeded from
 *   the day + viewer id, so the order is reproducible per day but does not
 *   always pick the same members — bands bucket, the seed randomises
 *   inside buckets. No engagement/popularity input exists anywhere here.
 * - **Exposures and interest outcomes never boost a member**: the only
 *   inputs are the all-time introduction count, the last-shown day, the
 *   alignment band and the seed. Receiving interest is structurally
 *   irrelevant (spec §5).
 *
 * The scheduler never pads: it returns as many candidates as the pool
 * provides, up to the target size (spec §4.3: "if fewer than 3 eligible,
 * show all available — never pad or fake").
 */

/** 32-bit FNV-1a — stable across runs and platforms, no crypto dependency. */
export function stableHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    // hash *= 16777619 (FNV prime), kept in 32 bits via Math.imul.
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32 — small, fast, deterministic PRNG seeded by a 32-bit int. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic in-place-free Fisher–Yates shuffle driven by `random`. */
export function seededShuffle<T>(items: readonly T[], random: () => number): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    // i and j are always valid indices (0 <= j <= i < length).
    const head = shuffled[i] as T;
    const tail = shuffled[j] as T;
    shuffled[i] = tail;
    shuffled[j] = head;
  }
  return shuffled;
}

/** The seed for one member's one day: day + member id, stable hash. */
export function dailySeed(day: string, viewerId: string): number {
  return stableHash(`${day}:${viewerId}`);
}

/** Band order for bucketing — a declaration match, never popularity. */
const BAND_ORDER: Record<AlignmentBand, number> = { high: 0, medium: 1, low: 2 };

export interface ScheduleCandidate {
  candidateId: string;
  exposure: CandidateExposure;
  band: AlignmentBand;
}

export interface ScheduleOptions {
  /** Europe/Brussels day, ISO date (e.g. "2026-12-27"). */
  day: string;
  viewerId: string;
  /** Target set size, already clamped to 3..5 by the caller. */
  targetSize: number;
  /** "Recently shown" window in days (RECENTLY_SHOWN_WINDOW_DAYS = 14). */
  recentlyShownWindowDays: number;
}

/**
 * Order eligible candidates for one member's daily set. Returns at most
 * `targetSize` candidate ids, most-deserved first.
 *
 * Pool layers (first fit wins):
 * 1. **unseen** — never shown before (new members prioritised);
 * 2. **rested** — shown, but not within the recently-shown window;
 * 3. **recent** — shown within the window; only used when layers 1+2
 *    cannot fill the set ("never show a candidate again while unseen
 *    eligible candidates exist" — the window keeps repeats apart).
 *
 * Within a layer: under-shown first (all-time count ascending), then band
 * bucket (high before low), then the seeded shuffle — deterministic per
 * (day, viewer), random inside bands.
 */
export function scheduleDailySet(
  candidates: readonly ScheduleCandidate[],
  options: ScheduleOptions,
): string[] {
  if (candidates.length === 0 || options.targetSize <= 0) return [];

  const unseen: ScheduleCandidate[] = [];
  const rested: ScheduleCandidate[] = [];
  const recent: ScheduleCandidate[] = [];

  for (const candidate of candidates) {
    const { lastShownDay } = candidate.exposure;
    if (lastShownDay === null) {
      unseen.push(candidate);
    } else if (daysBetween(lastShownDay, options.day) >= options.recentlyShownWindowDays) {
      rested.push(candidate);
    } else {
      recent.push(candidate);
    }
  }

  const random = mulberry32(dailySeed(options.day, options.viewerId));
  const ordered: string[] = [];

  for (const layer of [unseen, rested, recent]) {
    const sorted = [...layer].sort((a, b) => {
      if (a.exposure.allTimeCount !== b.exposure.allTimeCount) {
        return a.exposure.allTimeCount - b.exposure.allTimeCount;
      }
      const bandDiff = BAND_ORDER[a.band] - BAND_ORDER[b.band];
      if (bandDiff !== 0) return bandDiff;
      // Ties fall through to the seeded shuffle below — the sort is
      // stable, so equal-ranked candidates keep input order there.
      return 0;
    });
    // Group by (allTimeCount, band) and shuffle inside each group: the
    // seed randomises within alignment bands without disturbing the
    // under-shown-first / band-bucket order between groups.
    const groups = new Map<string, ScheduleCandidate[]>();
    for (const candidate of sorted) {
      const key = `${candidate.exposure.allTimeCount}:${candidate.band}`;
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [candidate]);
      else group.push(candidate);
    }
    for (const group of groups.values()) {
      ordered.push(...seededShuffle(group, random).map((c) => c.candidateId));
    }
    if (ordered.length >= options.targetSize) break;
  }

  return ordered.slice(0, options.targetSize);
}

/** Whole days between two ISO dates (b >= a), by UTC day arithmetic. */
function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.floor(ms / 86_400_000);
}
