import { randomUUID } from "node:crypto";

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { and, eq, isNull, or } from "drizzle-orm";
import { ErrorCodes, photoSchema, type Photo } from "@bowerbird/contracts";

import { brusselsDay } from "../matching/brussels-day.js";
import { DB, type Database } from "../db/db.module.js";
import {
  dailyIntroductions,
  matches,
  photos,
  users,
  type Photo as PhotoRow,
} from "../db/schema.js";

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
        // Same stable code as multer's limit rejection (the filter maps 413
        // to it) — one client-facing code for "upload too large" (audit F4).
        throw new PayloadTooLargeException({
          code: ErrorCodes.PAYLOAD_TOO_LARGE,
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
    // Fast path: reject at the cap before doing expensive work. The
    // authoritative check happens under the owner-row lock below.
    const existing = await this.db
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.userId, user.id));
    if (existing.length >= MAX_PHOTOS_PER_MEMBER) {
      throw this.capConflict();
    }

    const processed = await processPhotoUpload(file.buffer).catch((err: unknown): never => {
      mapUploadError(err); // never returns
    });

    const id = randomUUID();
    const storageKey = photoStorageKey(user.id);
    await this.storage.put(storageKey, processed.body);

    try {
      const row = await this.db.transaction(async (tx) => {
        // Serialise concurrent uploads for this owner (same pattern as
        // invite issuance): lock the member row so the cap check and the
        // insert cannot interleave — two uploads at the cap can no longer
        // both pass and produce cap+1 photos (audit F4).
        const [locked] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, user.id))
          .for("update")
          .limit(1);
        if (locked === undefined) {
          throw new NotFoundException({
            code: ErrorCodes.NOT_FOUND,
            message: "User not found",
          });
        }
        const owned = await tx
          .select({ id: photos.id })
          .from(photos)
          .where(eq(photos.userId, user.id));
        if (owned.length >= MAX_PHOTOS_PER_MEMBER) {
          throw this.capConflict();
        }
        const [inserted] = await tx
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
        if (inserted === undefined) {
          throw new Error(`photo insert returned no row for user ${user.id}`);
        }
        return inserted;
      });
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

  private capConflict(): ConflictException {
    return new ConflictException({
      code: ErrorCodes.CONFLICT,
      message: `Photo limit reached (${MAX_PHOTOS_PER_MEMBER} photos max)`,
    });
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
    return this.loadBytes(row);
  }

  /**
   * The photo bytes for a viewer (M3, TODO P1-3): the owner — or a member
   * whose **today's** daily set includes the owner, or with whom the viewer
   * has an active match. Everyone else gets null; the controller maps that
   * to the same 404 envelope as "no such photo", so access never leaks
   * existence.
   *
   * The owner's account must be active: an erased member's photo is served
   * to no one (the row outlives soft deletion until M5 hard-deletes).
   */
  async getForViewer(
    viewerId: string,
    photoId: string,
  ): Promise<{ photo: Photo; body: Buffer } | null> {
    const [row] = await this.db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
    if (row === undefined) return null;

    const [owner] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, row.userId), isNull(users.deletedAt)))
      .limit(1);
    if (owner === undefined) return null;

    if (row.userId !== viewerId) {
      const [inTodaySet] = await this.db
        .select({ id: dailyIntroductions.id })
        .from(dailyIntroductions)
        .where(
          and(
            eq(dailyIntroductions.viewerUserId, viewerId),
            eq(dailyIntroductions.candidateUserId, row.userId),
            eq(dailyIntroductions.day, brusselsDay()),
          ),
        )
        .limit(1);
      const [matched] = await this.db
        .select({ id: matches.id })
        .from(matches)
        .where(
          and(
            eq(matches.status, "active"),
            or(
              and(eq(matches.userLowId, viewerId), eq(matches.userHighId, row.userId)),
              and(eq(matches.userLowId, row.userId), eq(matches.userHighId, viewerId)),
            ),
          ),
        )
        .limit(1);
      if (inTodaySet === undefined && matched === undefined) return null;
    }

    return this.loadBytes(row);
  }

  /** Fetch the stored bytes for a photo row (metadata/bytes consistency). */
  private async loadBytes(row: PhotoRow): Promise<{ photo: Photo; body: Buffer }> {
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

  /**
   * Delete the owner's photo — artifact first, then the row (audit F4).
   * Returns false when the photo is not theirs.
   *
   * If storage is unavailable the photo stays in the account and a
   * `storage_unavailable` envelope is returned: no orphaned row pointing at
   * live bytes, no silent half-delete, and retrying is safe because both
   * drivers' delete is idempotent. (The reverse order — row first — could
   * 500 after the row was gone, orphaning the artifact.)
   */
  async deleteForOwner(userId: string, photoId: string): Promise<boolean> {
    const [row] = await this.db
      .select()
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
      .limit(1);
    if (row === undefined) return false;

    try {
      await this.storage.delete(row.storageKey);
    } catch (err) {
      // Log the photo id only — the storage key embeds the user id (F8).
      // The row still exists, so ops can trace the key from the id.
      this.logger.error(
        `photo ${row.id} artifact delete failed (${err instanceof Error ? err.name : "unknown"})`,
      );
      throw new ServiceUnavailableException({
        code: ErrorCodes.STORAGE_UNAVAILABLE,
        message: "Photo storage is temporarily unavailable — please try again",
      });
    }

    // Artifact is gone; if this delete fails the member can simply retry —
    // a retry finds the row, re-deletes the (idempotent) artifact, and
    // finishes. The 500 it raises is envelope-covered by the global filter.
    await this.db.delete(photos).where(and(eq(photos.id, row.id), eq(photos.userId, userId)));
    return true;
  }
}
