import { z } from "zod";

/**
 * Member photo metadata (M2, spec §4.1 "photos with EXIF stripping").
 *
 * The metadata row is what clients render; the bytes themselves are served
 * only through the authenticated photo endpoint. Uploads are re-encoded with
 * sharp at upload time — EXIF/GPS metadata is dropped, dimensions are capped,
 * and the output is always JPEG — so width/height/sizeBytes describe the
 * stored (re-encoded) artifact, not the original upload.
 */
export const PHOTO_CONTENT_TYPE = "image/jpeg";

/**
 * Shared photo limits — the single source for the API's enforcement (multer
 * limit, pipeline guard, per-member cap) and the web's display (audit F4/F6:
 * the web used to hardcode its own copies of these numbers).
 */
export const PHOTO_LIMITS = {
  /** M2 cap; spec §4.1: a few good photos, not a gallery. */
  maxPerMember: 6,
  /** Hard cap per upload — multer's limit and the pipeline's guard share it. */
  maxUploadBytes: 10 * 1024 * 1024,
  /** Longest edge of the stored (re-encoded) artifact. */
  maxEdgePx: 1600,
} as const;

export const photoSchema = z.object({
  id: z.uuid(),
  contentType: z.literal(PHOTO_CONTENT_TYPE),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sizeBytes: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});

export type Photo = z.infer<typeof photoSchema>;
