import { randomUUID } from "node:crypto";

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { ErrorCodes, photoSchema, type Photo } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { photos, type Photo as PhotoRow } from "../db/schema.js";

import {
  MAX_PHOTOS_PER_MEMBER,
  MAX_UPLOAD_BYTES,
  PHOTO_OUTPUT_CONTENT_TYPE,
  PhotoUploadError,
  processPhotoUpload,
} from "./photo-pipeline.js";
import { STORAGE_DRIVER, photoStorageKey, type StorageDriver } from "./storage.js";

/** Wire shape: DB timestamp → ISO string (contract: z.iso.datetime()). */
export function toWirePhoto(row: PhotoRow): Photo {
  return photoSchema.parse({
    id: row.id,
    contentType: row.contentType,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  });
}

function mapUploadError(err: unknown): never {
  if (err instanceof PhotoUploadError) {
    switch (err.code) {
      case "too_large":
        throw new PayloadTooLargeException({
          code: ErrorCodes.VALIDATION_FAILED,
          message: `Photos must be at most ${MAX_UPLOAD_BYTES} bytes`,
        });
      case "unsupported_type":
        throw new UnsupportedMediaTypeException({
          code: "unsupported_media_type",
          message: "Photos must be JPEG, PNG or WebP",
        });
      default:
        throw new BadRequestException({
          code: ErrorCodes.VALIDATION_FAILED,
          message: "That file could not be read as an image",
        });
    }
  }
  throw err;
}

/**
 * Member photos (M2). Owner-only in M2 — exposure rules arrive with M3/M4
 * matching. Uploads run the sharp pipeline (EXIF/GPS stripped, dimensions
 * capped) before they touch storage; the stored key is server-generated.
 */
@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
  ) {}

  async upload(user: { id: string }, file: { buffer: Buffer }): Promise<Photo> {
    const existing = await this.db
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.userId, user.id));
    if (existing.length >= MAX_PHOTOS_PER_MEMBER) {
      throw new ConflictException({
        code: ErrorCodes.CONFLICT,
        message: `Photo limit reached (${MAX_PHOTOS_PER_MEMBER} photos max)`,
      });
    }

    let processed;
    try {
      processed = await processPhotoUpload(file.buffer);
    } catch (err) {
      mapUploadError(err);
    }

    const id = randomUUID();
    const storageKey = photoStorageKey(user.id);
    await this.storage.put(storageKey, processed.body);

    try {
      const [row] = await this.db
        .insert(photos)
        .values({
          id,
          userId: user.id,
          storageKey,
          contentType: PHOTO_OUTPUT_CONTENT_TYPE,
          width: processed.width,
          height: processed.height,
          sizeBytes: processed.body.length,
        })
        .returning();
      if (row === undefined) {
        throw new Error(`photo insert returned no row for user ${user.id}`);
      }
      this.logger.log(
        `photo uploaded for user ${user.id} (${processed.width}x${processed.height})`,
      );
      return toWirePhoto(row);
    } catch (err) {
      // Roll back the stored artifact so storage and DB never diverge.
      await this.storage.delete(storageKey).catch(() => undefined);
      throw err;
    }
  }

  async list(userId: string): Promise<Photo[]> {
    const rows = await this.db
      .select()
      .from(photos)
      .where(eq(photos.userId, userId))
      .orderBy(photos.createdAt);
    return rows.map(toWirePhoto);
  }

  /** The owner's photo bytes + metadata, or null when it is not theirs. */
  async getForOwner(
    userId: string,
    photoId: string,
  ): Promise<{ photo: Photo; body: Buffer } | null> {
    const [row] = await this.db
      .select()
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
      .limit(1);
    if (row === undefined) return null;
    const body = await this.storage.get(row.storageKey);
    if (body === null) {
      // Metadata without bytes — inconsistent state; surface it, don't hide it.
      this.logger.error(
        `photo ${row.id} metadata exists but storage key ${row.storageKey} does not`,
      );
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "Photo is no longer available",
      });
    }
    return { photo: toWirePhoto(row), body };
  }

  /** Delete the owner's photo (storage + row). Returns false when not theirs. */
  async deleteForOwner(userId: string, photoId: string): Promise<boolean> {
    const [row] = await this.db
      .delete(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
      .returning();
    if (row === undefined) return false;
    await this.storage.delete(row.storageKey);
    return true;
  }
}
