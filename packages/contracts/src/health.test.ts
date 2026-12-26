import { describe, expect, it } from "vitest";

import { healthResponseSchema, isHealthy } from "./health.js";

describe("healthResponseSchema", () => {
  it("accepts a fully healthy payload", () => {
    const payload = { status: "ok", database: "ok" };
    expect(healthResponseSchema.parse(payload)).toEqual(payload);
    expect(isHealthy(payload)).toBe(true);
  });

  it("accepts a degraded payload (database unreachable)", () => {
    const payload = { status: "degraded", database: "unavailable" };
    expect(healthResponseSchema.parse(payload)).toEqual(payload);
    expect(isHealthy(payload)).toBe(false);
  });

  it("rejects unknown statuses", () => {
    expect(healthResponseSchema.safeParse({ status: "up", database: "ok" }).success).toBe(false);
    expect(healthResponseSchema.safeParse({ status: "ok", database: "down" }).success).toBe(false);
  });

  it("rejects a payload without the required fields", () => {
    expect(healthResponseSchema.safeParse({}).success).toBe(false);
    expect(healthResponseSchema.safeParse({ status: "ok" }).success).toBe(false);
  });
});
