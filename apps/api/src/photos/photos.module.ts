import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { AuthModule } from "../auth/auth.module.js";
import type { Env } from "../config/env.js";

import { PhotosController } from "./photos.controller.js";
import { PhotosService } from "./photos.service.js";
import { STORAGE_DRIVER, createStorageDriver, type StorageDriver } from "./storage.js";

/** Member photos: sharp pipeline, storage drivers (local | S3), owner-only API. */
@Module({
  imports: [AuthModule],
  controllers: [PhotosController],
  providers: [
    PhotosService,
    {
      provide: STORAGE_DRIVER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): StorageDriver => createStorageDriver(config),
    },
  ],
  exports: [PhotosService],
})
export class PhotosModule {}
