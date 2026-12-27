import { describe, expect, it } from "vitest";

import { PHOTO_LIMITS, photoSchema } from "./photo.js";

const valid = {
  id: "00000000-0000-0000-0000-000000000000",
  contentType: "image/jpeg" as const,
  width: 1200,
  height: 800,
  sizeBytes: 204_800,
  createdAt: "2026-12-26T20:00:00.000Z",
};

describe("PHOTO_LIMITS (shared with API enforcement + web display)", () => {
  it("carries the reviewed M2 limits", () => {
    expect(PHOTO_LIMITS.maxPerMember).toBe(6);
    expect(PHOTO_LIMITS.maxUploadBytes).toBe(10 * 1024 * 1024);
    expect(PHOTO_LIMITS.maxEdgePx).toBe(1600);
  });
});

describe("photoSchema", () => {
  it("accepts a stored-photo metadata row", () => {
    expect(photoSchema.parse(valid)).toEqual(valid);
  });

  it("only accepts the re-encoded JPEG content type", () => {
    expect(photoSchema.safeParse({ ...valid, contentType: "image/png" }).success).toBe(false);
    expect(photoSchema.safeParse({ ...valid, contentType: "image/webp" }).success).toBe(false);
  });

  it("requires positive dimensions and size", () => {
    expect(photoSchema.safeParse({ ...valid, width: 0 }).success).toBe(false);
    expect(photoSchema.safeParse({ ...valid, height: -1 }).success).toBe(false);
    expect(photoSchema.safeParse({ ...valid, sizeBytes: 0 }).success).toBe(false);
  });

  it("requires a uuid and an ISO timestamp", () => {
    expect(photoSchema.safeParse({ ...valid, id: "nope" }).success).toBe(false);
    expect(photoSchema.safeParse({ ...valid, createdAt: "yesterday" }).success).toBe(false);
  });
});
