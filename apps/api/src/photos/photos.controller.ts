import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
  NotFoundException,
  StreamableFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "zod";
import { ErrorCodes, photoSchema, type Photo } from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { MAX_UPLOAD_BYTES, PHOTO_OUTPUT_CONTENT_TYPE } from "./photo-pipeline.js";
import { PhotosService } from "./photos.service.js";

const photoIdSchema = z.uuid();
const photoListSchema = z.array(photoSchema);

/**
 * Member photos (M2). Every endpoint is session-guarded and owner-scoped —
 * M2 has no cross-member photo exposure (that arrives with M3/M4 matching).
 */
@Controller("me/photos")
@UseGuards(SessionGuard)
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  /** Upload one photo: re-encoded (EXIF/GPS stripped), dimensions capped. */
  @Post()
  @HttpCode(201)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  async upload(
    @CurrentUser() user: User,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<Photo> {
    if (file === undefined) {
      throw new BadRequestException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: "A photo file is required (multipart field: file)",
      });
    }
    return photoSchema.parse(await this.photos.upload(user, file));
  }

  /** The member's own photos, oldest first. */
  @Get()
  async list(
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Photo[]> {
    // Owner-only photo data: no shared/proxy cache may retain it (audit F4).
    res.setHeader("Cache-Control", "private, no-store");
    return photoListSchema.parse(await this.photos.list(user.id));
  }

  /** The photo bytes — authenticated, owner-only. */
  @Get(":id")
  async file(
    @CurrentUser() user: User,
    @Param("id", new ZodPipe(photoIdSchema)) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    // Owner-only photo data: no shared/proxy cache may retain it (audit F4).
    res.setHeader("Cache-Control", "private, no-store");
    const found = await this.photos.getForOwner(user.id, id);
    if (found === null) {
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "Photo not found",
      });
    }
    // StreamableFile is Nest's binary path: the bytes go out as-is (a raw
    // Buffer return would be JSON-serialized) with the declared type.
    return new StreamableFile(found.body, { type: PHOTO_OUTPUT_CONTENT_TYPE });
  }

  /** Remove one of the member's own photos (storage + row). */
  @Delete(":id")
  @HttpCode(204)
  async remove(
    @CurrentUser() user: User,
    @Param("id", new ZodPipe(photoIdSchema)) id: string,
  ): Promise<void> {
    const deleted = await this.photos.deleteForOwner(user.id, id);
    if (!deleted) {
      throw new NotFoundException({
        code: ErrorCodes.NOT_FOUND,
        message: "Photo not found",
      });
    }
  }
}
