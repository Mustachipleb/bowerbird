import sharp from "sharp";

/**
 * The photo pipeline (architecture §4): every upload is re-encoded with
 * sharp — EXIF/GPS metadata is dropped, orientation is applied, dimensions
 * are capped, and the output is always JPEG. The original bytes never reach
 * storage, so neither location data nor camera fingerprints survive an upload.
 */

/** Reject anything larger before decoding (multer enforces the same cap). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Longest edge of the stored artifact. */
export const MAX_PHOTO_EDGE_PX = 1600;
/** M2 cap; enforced in PhotosService (spec §4.1: a few good photos, not a gallery). */
export const MAX_PHOTOS_PER_MEMBER = 6;

export const PHOTO_OUTPUT_CONTENT_TYPE = "image/jpeg";

/** Input formats accepted — sniffed from the bytes, never from the header. */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

export type PhotoUploadErrorCode = "too_large" | "unreadable" | "unsupported_type";

export class PhotoUploadError extends Error {
  constructor(readonly code: PhotoUploadErrorCode) {
    super(code);
    this.name = "PhotoUploadError";
  }
}

export interface ProcessedPhoto {
  body: Buffer;
  width: number;
  height: number;
}

export async function processPhotoUpload(input: Buffer): Promise<ProcessedPhoto> {
  if (input.length === 0) throw new PhotoUploadError("unreadable");
  if (input.length > MAX_UPLOAD_BYTES) throw new PhotoUploadError("too_large");

  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new PhotoUploadError("unreadable");
  }
  if (format === undefined || !ACCEPTED_FORMATS.has(format)) {
    throw new PhotoUploadError("unsupported_type");
  }

  // .rotate() applies the EXIF orientation *before* re-encoding; the re-encode
  // itself carries no .withMetadata(), so all EXIF/GPS tags are stripped.
  const out = await sharp(input)
    .rotate()
    .resize({
      width: MAX_PHOTO_EDGE_PX,
      height: MAX_PHOTO_EDGE_PX,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return { body: out.data, width: out.info.width, height: out.info.height };
}
