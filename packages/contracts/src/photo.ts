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

export const photoSchema = z.object({
  id: z.uuid(),
  contentType: z.literal(PHOTO_CONTENT_TYPE),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sizeBytes: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});

export type Photo = z.infer<typeof photoSchema>;
