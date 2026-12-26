import {
  DEFAULT_INVITE_CAP,
  DEFAULT_INVITES_PER_MONTH,
  addMonthsClamped,
  availableInvites,
  wholeMonthsBetween,
} from "./balance.js";

/**
 * Invite budget fairness properties (spec §3.1 — "replenished by time and
 * standing only — not by activity, likes, or contribution"), incl. the audit
 * F1 regression: the cap limits the **banked balance**, not lifetime earnings.
 * - accrual depends solely on elapsed whole months, never on behaviour;
 * - the bank is capped (5) and never negative;
 * - a steady issuer keeps getting 2/month forever;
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
    issuances: [] as Date[],
  };

  it("spec defaults are 2/month banked to 5", () => {
    expect(DEFAULT_INVITES_PER_MONTH).toBe(2);
    expect(DEFAULT_INVITE_CAP).toBe(5);
  });

  it("a brand-new member has nothing to give yet", () => {
    expect(availableInvites({ ...base, createdAt: NOW })).toBe(0);
    // One day after creating the account, still nothing (first anniversary
    // is a month away).
    const nextDay = new Date(NOW.getTime() + 86_400_000);
    expect(availableInvites({ ...base, createdAt: NOW, now: nextDay })).toBe(0);
  });

  it("accrues 2 per whole month, banking up to the cap when never issued", () => {
    // F1 acceptance (b): never issuing caps at 5 — and stays there.
    expect(availableInvites({ ...base, createdAt: monthsAgo(1) })).toBe(2);
    expect(availableInvites({ ...base, createdAt: monthsAgo(2) })).toBe(4);
    expect(availableInvites({ ...base, createdAt: monthsAgo(3) })).toBe(5); // capped
    expect(availableInvites({ ...base, createdAt: monthsAgo(24) })).toBe(5); // still capped
  });

  it("F1 regression: a steady issuer keeps 2 available every month, forever", () => {
    // F1 acceptance (a): issuing 2 every month for 12 months always yields
    // 2 available each month. The old formula capped lifetime *earnings*
    // (min(5, months×2) − issued), which dropped a steady issuer to 0 after
    // their fifth lifetime invite — permanently.
    const createdAt = new Date("2026-01-15T00:00:00.000Z");
    // Issue 2 invites on the 20th of each month (just after the 15th
    // anniversary accrual), for 12 months: 2026-02-20 … 2027-01-20.
    const issuances: Date[] = [];
    const monthDays: Date[] = []; // the 20th of each issuance month
    for (let m = 0; m < 12; m += 1) {
      const d = addMonthsClamped(createdAt, m + 1);
      d.setUTCDate(20); // 20th of each month
      monthDays.push(new Date(d));
      issuances.push(d, new Date(d.getTime() + 1000)); // two per month
    }

    // Right before each month's issuance, exactly 2 are available.
    for (let m = 0; m < 12; m += 1) {
      const before = availableInvites({
        ...base,
        createdAt,
        issuances: issuances.slice(0, m * 2),
        now: monthDays[m],
      });
      expect(before).toBe(2);
    }
    // And the streak continues past month 12 (the old model said 0 forever).
    const next = addMonthsClamped(createdAt, 13);
    next.setUTCDate(20);
    expect(
      availableInvites({ ...base, createdAt, issuances, now: next }),
    ).toBe(2);
  });

  it("issuing draws down the bank but never below zero", () => {
    const createdAt = new Date("2026-01-15T00:00:00.000Z");
    const at = (month: number, day: number) => {
      const d = addMonthsClamped(createdAt, month);
      d.setUTCDate(day);
      return d;
    };
    // One month in, 2 accrued; issue 1 → 1 available.
    expect(
      availableInvites({ ...base, createdAt, issuances: [at(1, 20)], now: at(1, 21) }),
    ).toBe(1);
    // Over-issuance (which the API prevents) empties the bank — never
    // negative — and does not eat future accruals: the next two anniversaries
    // still bank 2 each.
    const over = [at(1, 20), at(1, 20), at(1, 20)]; // 3 issued, only 2 accrued
    expect(availableInvites({ ...base, createdAt, issuances: over, now: at(1, 21) })).toBe(0);
    expect(availableInvites({ ...base, createdAt, issuances: over, now: at(3, 10) })).toBe(2);
  });

  it("accruals at an issuance instant apply before the drawdown", () => {
    // Account created 2026-01-15; the invite is issued exactly on the
    // 2026-02-15 anniversary: the month's accrual is already banked.
    const createdAt = new Date("2026-01-15T00:00:00.000Z");
    const anniversary = new Date("2026-02-15T00:00:00.000Z");
    expect(
      availableInvites({ ...base, createdAt, issuances: [anniversary], now: anniversary }),
    ).toBe(1); // 2 accrued − 1 issued
    // One day earlier, nothing had accrued yet.
    const dayBefore = new Date("2026-02-14T23:59:59.000Z");
    expect(availableInvites({ ...base, createdAt, now: dayBefore })).toBe(0);
  });

  it("issuances in any input order give the same result", () => {
    const createdAt = monthsAgo(6);
    const first = new Date(createdAt.getTime() + 32 * 86_400_000);
    const second = new Date(createdAt.getTime() + 61 * 86_400_000);
    expect(
      availableInvites({ ...base, createdAt, issuances: [first, second], now: NOW }),
    ).toBe(availableInvites({ ...base, createdAt, issuances: [second, first], now: NOW }));
  });

  it("a paused budget is zero regardless of time or issuing", () => {
    expect(
      availableInvites({ ...base, createdAt: monthsAgo(12), paused: true }),
    ).toBe(0);
    expect(
      availableInvites({
        ...base,
        createdAt: monthsAgo(12),
        paused: true,
        issuances: [monthsAgo(1)],
      }),
    ).toBe(0);
  });

  it("is behaviour-independent: only createdAt/issuances/paused matter", () => {
    // Two members with identical inputs get identical budgets — no hidden
    // engagement dependence is even representable.
    const createdAt = monthsAgo(4);
    const issuances = [new Date(createdAt.getTime() + 30 * 86_400_000)];
    const a = availableInvites({ ...base, createdAt, issuances });
    const b = availableInvites({ ...base, createdAt, issuances });
    expect(a).toBe(b);
  });

  it("honours custom per-month/cap (env-overridable, defaults are the spec)", () => {
    // Two accruals of 3, capped at 4.
    expect(
      availableInvites({ ...base, createdAt: monthsAgo(2), perMonth: 3, cap: 4 }),
    ).toBe(4);
    // Anniversary lands exactly on `now`; the invite is issued at that same
    // instant, so the accrual applies before the drawdown → 0.
    expect(
      availableInvites({
        ...base,
        createdAt: monthsAgo(1),
        perMonth: 1,
        cap: 5,
        issuances: [NOW],
      }),
    ).toBe(0);
  });
});