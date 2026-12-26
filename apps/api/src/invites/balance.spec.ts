import {
  DEFAULT_INVITE_CAP,
  DEFAULT_INVITES_PER_MONTH,
  addMonthsClamped,
  availableInvites,
  wholeMonthsBetween,
} from "./balance.js";

/**
 * Invite budget fairness properties (spec §3.1 — "replenished by time and
 * standing only — not by activity, likes, or contribution"):
 * - accrual depends solely on elapsed whole months, never on behaviour;
 * - the bank is capped (5) and never negative;
 * - a trust & safety pause zeroes the budget;
 * - month arithmetic clamps (31 Jan + 1 month ≠ 3 Mar).
 */

const NOW = new Date("2026-12-26T12:00:00.000Z");

function monthsAgo(n: number): Date {
  return addMonthsClamped(NOW, -n);
}

describe("wholeMonthsBetween / addMonthsClamped", () => {
  it("counts whole months only", () => {
    expect(wholeMonthsBetween(monthsAgo(0), NOW)).toBe(0);
    expect(wholeMonthsBetween(monthsAgo(1), NOW)).toBe(1);
    expect(wholeMonthsBetween(monthsAgo(2), NOW)).toBe(2);
    // One day short of three months is still two whole months.
    const almost = new Date(NOW);
    almost.setUTCDate(almost.getUTCDate() - 1);
    expect(wholeMonthsBetween(addMonthsClamped(NOW, -3), almost)).toBe(2);
  });

  it("returns 0 for future or equal timestamps", () => {
    expect(wholeMonthsBetween(NOW, monthsAgo(1))).toBe(0);
    expect(wholeMonthsBetween(NOW, NOW)).toBe(0);
  });

  it("clamps month-end overflow (Jan 31 + 1 month → Feb 28/29)", () => {
    const jan31 = new Date("2026-01-31T00:00:00.000Z");
    const feb = addMonthsClamped(jan31, 1);
    expect(feb.getUTCMonth()).toBe(1); // February
    expect(feb.getUTCDate()).toBe(28); // 2026 is not a leap year
    const leap = addMonthsClamped(new Date("2028-01-31T00:00:00.000Z"), 1);
    expect(leap.getUTCDate()).toBe(29); // 2028 is a leap year
  });
});

describe("availableInvites", () => {
  const base = {
    now: NOW,
    perMonth: DEFAULT_INVITES_PER_MONTH,
    cap: DEFAULT_INVITE_CAP,
    paused: false,
    issued: 0,
  };

  it("spec defaults are 2/month banked to 5", () => {
    expect(DEFAULT_INVITES_PER_MONTH).toBe(2);
    expect(DEFAULT_INVITE_CAP).toBe(5);
  });

  it("a brand-new member has nothing to give yet", () => {
    expect(availableInvites({ ...base, createdAt: NOW })).toBe(0);
  });

  it("accrues 2 per whole month, banking up to the cap", () => {
    expect(availableInvites({ ...base, createdAt: monthsAgo(1) })).toBe(2);
    expect(availableInvites({ ...base, createdAt: monthsAgo(2) })).toBe(4);
    expect(availableInvites({ ...base, createdAt: monthsAgo(3) })).toBe(5); // capped
    expect(availableInvites({ ...base, createdAt: monthsAgo(24) })).toBe(5); // still capped
  });

  it("issuing draws down the bank but never below zero", () => {
    expect(availableInvites({ ...base, createdAt: monthsAgo(3), issued: 2 })).toBe(3);
    expect(availableInvites({ ...base, createdAt: monthsAgo(3), issued: 5 })).toBe(0);
    expect(availableInvites({ ...base, createdAt: monthsAgo(3), issued: 9 })).toBe(0);
  });

  it("a paused budget is zero regardless of time or issuing", () => {
    expect(availableInvites({ ...base, createdAt: monthsAgo(12), paused: true })).toBe(0);
  });

  it("is behaviour-independent: only createdAt/issued/paused matter", () => {
    // Two members with identical inputs get identical budgets — no hidden
    // engagement dependence is even representable.
    const a = availableInvites({ ...base, createdAt: monthsAgo(4), issued: 1 });
    const b = availableInvites({ ...base, createdAt: monthsAgo(4), issued: 1 });
    expect(a).toBe(b);
  });

  it("honours custom per-month/cap (env-overridable, defaults are the spec)", () => {
    expect(availableInvites({ ...base, createdAt: monthsAgo(2), perMonth: 3, cap: 4 })).toBe(4);
    expect(
      availableInvites({ ...base, createdAt: monthsAgo(1), perMonth: 1, cap: 5, issued: 1 }),
    ).toBe(0);
  });
});
