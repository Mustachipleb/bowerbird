import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { Env } from "../config/env.js";

/**
 * Photo storage abstraction (architecture §4, product decision 2026-12-26).
 *
 * M2 ships the local-disk driver (a Docker volume in the stack); the S3
 * driver (Hetzner Object Storage or any S3-compatible endpoint) is implemented
 * and switched on with `STORAGE_DRIVER=s3` — no code changes needed.
 *
 * Keys are always generated server-side (`photos/<userId>/<uuid>.jpg`); the
 * drivers never accept caller-supplied paths beyond that, and the local driver
 * additionally guards against path traversal.
 */
export interface StorageDriver {
  put(key: string, body: Buffer): Promise<void>;
  /** The stored bytes, or null when the key does not exist. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

/** DI token for the configured StorageDriver. */
export const STORAGE_DRIVER = Symbol("bowerbird.storage");

export class LocalDiskDriver implements StorageDriver {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private pathFor(key: string): string {
    const resolved = path.resolve(this.root, key);
    if (!resolved.startsWith(this.root + path.sep)) {
      throw new Error(`Storage key escapes the root directory: ${key}`);
    }
    return resolved;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const file = this.pathFor(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.pathFor(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}

export class S3Driver implements StorageDriver {
  private readonly logger = new Logger(S3Driver.name);

  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async put(key: string, body: Buffer): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: "image/jpeg",
      }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (out.Body === undefined) return null;
      return Buffer.from(await out.Body.transformToByteArray());
    } catch (err) {
      if ((err as { name?: string }).name === "NoSuchKey") return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** Build the driver from env (STORAGE_DRIVER=local|s3; validated in env.ts). */
export function createStorageDriver(config: ConfigService<Env, true>): StorageDriver {
  const driver = config.get("STORAGE_DRIVER", { infer: true });
  if (driver === "s3") {
    const client = new S3Client({
      region: config.get("S3_REGION", { infer: true }) ?? "eu-central-1",
      endpoint: config.get("S3_ENDPOINT", { infer: true }),
      forcePathStyle: config.get("S3_ENDPOINT", { infer: true }) !== undefined,
      credentials: {
        accessKeyId: config.get("S3_ACCESS_KEY_ID", { infer: true }) ?? "",
        secretAccessKey: config.get("S3_SECRET_ACCESS_KEY", { infer: true }) ?? "",
      },
    });
    return new S3Driver(client, config.get("S3_BUCKET", { infer: true }) ?? "");
  }
  return new LocalDiskDriver(config.get("STORAGE_LOCAL_DIR", { infer: true }));
}

/** Server-generated storage key — never derived from client input. */
export function photoStorageKey(userId: string): string {
  return `photos/${userId}/${randomUUID()}.jpg`;
}
