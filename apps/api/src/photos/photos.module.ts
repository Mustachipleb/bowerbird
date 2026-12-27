import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { AuthModule } from "../auth/auth.module.js";
import type { Env } from "../config/env.js";

import { PhotoAccessController, PhotosController } from "./photos.controller.js";
import { PhotosService } from "./photos.service.js";
import { STORAGE_DRIVER, createStorageDriver, type StorageDriver } from "./storage.js";

/** Member photos: sharp pipeline, storage drivers (local | S3), owner API +
 *  M3 cross-member byte access (gated on today's introductions/matches). */
@Module({
  imports: [AuthModule],
  controllers: [PhotosController, PhotoAccessController],
  providers: [
    PhotosService,
    {
      provide: STORAGE_DRIVER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): StorageDriver => createStorageDriver(config),
    },
  ],
  // STORAGE_DRIVER is exported for the data-rights module (TODO P3-4): the
  // export embeds the photo bytes, erasure removes the artifacts.
  exports: [PhotosService, STORAGE_DRIVER],
})
export class PhotosModule {}
