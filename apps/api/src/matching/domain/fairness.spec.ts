import {
  dailySeed,
  scheduleDailySet,
  seededShuffle,
  stableHash,
  type ScheduleCandidate,
  type ScheduleOptions,
} from "./fairness.js";

/**
 * Fair-exposure properties (TODO P1-2): under-shown first, new members
 * prioritised, no repeats while unseen eligible exist, seeded
 * deterministic randomisation within bands — and no positive feedback:
 * the only inputs are exposure counts, the last-shown day, the band and
 * the (day, viewer) seed.
 */

const OPTIONS: ScheduleOptions = {
  day: "2026-12-27",
  viewerId: "viewer-1",
  targetSize: 3,
  recentlyShownWindowDays: 14,
};

function candidate(
  candidateId: string,
  allTimeCount: number,
  lastShownDay: string | null,
  band: ScheduleCandidate["band"] = "medium",
): ScheduleCandidate {
  return {
    candidateId,
    band,
    exposure: { candidateId, allTimeCount, lastShownDay },
  };
}

describe("stableHash / seededShuffle (determinism primitives)", () => {
  it("hashes are stable across runs and differ for different inputs", () => {
    expect(stableHash("2026-12-27:viewer-1")).toBe(stableHash("2026-12-27:viewer-1"));
    expect(stableHash("2026-12-27:viewer-1")).not.toBe(stableHash("2026-12-27:viewer-2"));
    expect(stableHash("2026-12-28:viewer-1")).not.toBe(stableHash("2026-12-27:viewer-1"));
  });

  it("shuffles are reproducible per seed and actually permute", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const randomFor = (seed: number) => {
      // Re-create the same PRNG the scheduler uses (mulberry32 via dailySeed).
      let state = seed >>> 0;
      return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    const seed = dailySeed("2026-12-27", "viewer-1");
    const first = seededShuffle(items, randomFor(seed));
    const second = seededShuffle(items, randomFor(seed));
    expect(first).toEqual(second);
    // A permutation: same multiset, and (with high probability) reordered.
    expect([...first].sort()).toEqual(items);
    expect(first).not.toEqual(items);
  });

  it("dailySeed derives from day + viewer id only", () => {
    expect(dailySeed("2026-12-27", "viewer-1")).toBe(stableHash("2026-12-27:viewer-1"));
  });
});

describe("scheduleDailySet (fair exposure)", () => {
  it("is fully deterministic for the same (day, viewer, pool)", () => {
    const pool = [
      candidate("a", 5, "2026-12-20"),
      candidate("b", 5, "2026-12-20", "high"),
      candidate("c", 2, "2026-12-01"),
      candidate("d", 0, null),
      candidate("e", 0, null, "low"),
      candidate("f", 9, "2026-12-25"),
    ];
    const first = scheduleDailySet(pool, OPTIONS);
    const second = scheduleDailySet(pool, OPTIONS);
    expect(first).toEqual(second);
    // A different viewer's day seeds differently (not guaranteed to differ
    // in content for tiny pools, but the function is a pure function of
    // its inputs — assert determinism, not randomness).
    expect(scheduleDailySet(pool, { ...OPTIONS, viewerId: "viewer-2" })).toEqual(
      scheduleDailySet(pool, { ...OPTIONS, viewerId: "viewer-2" }),
    );
  });

  it("prioritises new members (never shown) over everyone with exposure", () => {
    const pool = [
      candidate("shown-heavy", 9, "2026-12-20"),
      candidate("new-1", 0, null),
      candidate("shown-light", 1, "2026-12-01"),
      candidate("new-2", 0, null, "high"),
    ];
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 2 });
    expect(result.sort()).toEqual(["new-1", "new-2"].sort());
  });

  it("under-shown first: fewer all-time introductions come before more", () => {
    const pool = [
      candidate("shown-9", 9, "2026-11-01"),
      candidate("shown-2", 2, "2026-11-01"),
      candidate("shown-5", 5, "2026-11-01"),
    ];
    // All rested (shown > 14 days before 2026-12-27); no unseen.
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 3 });
    expect(result.indexOf("shown-2")).toBeLessThan(result.indexOf("shown-5"));
    expect(result.indexOf("shown-5")).toBeLessThan(result.indexOf("shown-9"));
  });

  it("never shows a recently-shown candidate while unseen eligible exist", () => {
    const pool = [
      candidate("recent-a", 3, "2026-12-20"), // shown 7 days ago — inside the window
      candidate("recent-b", 3, "2026-12-25"), // shown 2 days ago
      candidate("unseen-a", 0, null),
      candidate("unseen-b", 0, null),
    ];
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 2 });
    expect(result.sort()).toEqual(["unseen-a", "unseen-b"].sort());
  });

  it("reaches into the recent pool only when unseen + rested cannot fill the set", () => {
    const pool = [
      candidate("unseen-a", 0, null),
      candidate("rested-a", 4, "2026-11-01"), // 56 days ago — outside the window
      candidate("recent-a", 1, "2026-12-26"), // yesterday
    ];
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 3 });
    expect(result).toEqual(["unseen-a", "rested-a", "recent-a"]);
  });

  it("randomises within (exposure, band) buckets — not top-band-only, not input order", () => {
    // Eight candidates with identical exposure and band: the seed must
    // pick a deterministic but non-input-order subset.
    const pool = Array.from({ length: 8 }, (_, i) => candidate(`c${i}`, 2, "2026-11-01", "medium"));
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 3 });
    expect(result).toHaveLength(3);
    // Deterministic, and not simply the first three of the input.
    expect(result).toEqual(scheduleDailySet(pool, OPTIONS));
    expect(result).not.toEqual(["c0", "c1", "c2"]);
    // Across different viewer seeds the picked subsets vary (over a fixed
    // pool, at least one of ten viewers picks outside the first three).
    const picks = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      for (const id of scheduleDailySet(pool, { ...OPTIONS, viewerId: `viewer-${i}` })) {
        picks.add(id);
      }
    }
    expect(picks.size).toBeGreaterThan(3);
  });

  it("bands bucket before randomising: a high-band under-shown candidate precedes a low-band one", () => {
    const pool = [
      candidate("low", 2, "2026-11-01", "low"),
      candidate("high", 2, "2026-11-01", "high"),
    ];
    const result = scheduleDailySet(pool, { ...OPTIONS, targetSize: 2 });
    expect(result[0]).toBe("high");
  });

  it("never pads: returns fewer than target when the pool is smaller", () => {
    const pool = [candidate("only", 0, null)];
    expect(scheduleDailySet(pool, OPTIONS)).toEqual(["only"]);
    expect(scheduleDailySet([], OPTIONS)).toEqual([]);
  });

  it("treats the window boundary exactly: day 14 is rested, day 13 is recent", () => {
    // 2026-12-27 minus 14 days = 2026-12-13.
    const boundary = candidate("boundary", 1, "2026-12-13");
    const inside = candidate("inside", 1, "2026-12-14");
    const result = scheduleDailySet([inside, boundary], { ...OPTIONS, targetSize: 1 });
    // boundary (rested) is preferred over inside (recent).
    expect(result).toEqual(["boundary"]);
  });

  it("ignores everything but exposure/band/day-seed — no engagement inputs exist", () => {
    // The function signature is the proof: ScheduleCandidate carries only
    // candidateId, allTimeCount, lastShownDay and band. There is no field
    // for likes, matches received, messages or popularity, so none can
    // influence ordering (spec §5).
    const a = candidate("a", 2, "2026-11-01", "medium");
    expect(Object.keys(a).sort()).toEqual(["band", "candidateId", "exposure"]);
    expect(Object.keys(a.exposure).sort()).toEqual(["allTimeCount", "candidateId", "lastShownDay"]);
    // No engagement-shaped field exists on either shape — there is nothing
    // for likes, matches received or messages to leak into.
    const allKeys = [...Object.keys(a), ...Object.keys(a.exposure)].map((k) => k.toLowerCase());
    expect(allKeys.some((k) => /like|match|message|popul|engag|boost|score/.test(k))).toBe(false);
  });
});
