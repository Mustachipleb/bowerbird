import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import {
  PayloadTooLargeException,
  ServiceUnavailableException,
} from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import * as schema from "../../src/db/schema.js";
import {
  MAX_PHOTOS_PER_MEMBER,
  MAX_UPLOAD_BYTES,
} from "../../src/photos/photo-pipeline.js";
import { PhotosService } from "../../src/photos/photos.service.js";
import type { StorageDriver } from "../../src/photos/storage.js";
import { prepareDatabase, testPool } from "../helpers/db.js";
import { buildPlainJpeg } from "../helpers/images.js";

/**
 * Photo upload/delete hardening (audit F4): the cap must survive concurrent
 * uploads (owner-row lock), a failed delete must not half-delete (artifact
 * first + `storage_unavailable` envelope), the pipeline's too-large rejection
 * must carry the same code as multer's, and owner-only photo responses must
 * be uncacheable.
 *
 * Real HTTP + real Postgres + local photo storage, like the M2 bower spec.
 */
describe("Photos hardening (integration)", () => {
  let app: INestApplication;
  let pool: Pool;

  beforeAll(async () => {
    await prepareDatabase();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    pool = testPool();
  });

  afterAll(async () => {
    await pool?.end();
    await app?.close();
  });

  /** A user + a valid session row; returns the session cookie header value. */
  async function member(email: string): Promise<{ userId: string; cookie: string }> {
    const { rows } = await pool.query(`INSERT INTO users (email) VALUES ($1) RETURNING id`, [
      email,
    ]);
    const userId = rows[0].id as string;
    const token = newSessionToken();
    await pool.query(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [
      userId,
      hashToken(token),
      new Date(Date.now() + 86_400_000),
    ]);
    return { userId, cookie: `bb_session=${token}` };
  }

  const http = () => request(app.getHttpServer());

  /** Photo artifacts stored for one member (the local driver root is shared). */
  async function storedPhotosFor(userId: string): Promise<string[]> {
    const { readdir } = await import("node:fs/promises");
    const dir = `${process.env.STORAGE_LOCAL_DIR}/photos/${userId}`;
    try {
      return await readdir(dir);
    } catch {
      return [];
    }
  }

  it("serialises concurrent uploads at the cap: exactly one wins, no orphan artifacts", async () => {
    const racer = await member(`racer-${Math.random().toString(36).slice(2)}@example.org`);
    // One slot short of the cap, then fire the last two slots concurrently.
    for (let i = 0; i < MAX_PHOTOS_PER_MEMBER - 1; i++) {
      await http()
        .post("/api/me/photos")
        .set("Cookie", racer.cookie)
        .attach("file", await buildPlainJpeg(16, 16), `pre-${i}.jpg`)
        .expect(201);
    }

    const [a, b] = await Promise.all([
      http()
        .post("/api/me/photos")
        .set("Cookie", racer.cookie)
        .attach("file", await buildPlainJpeg(16, 16), "race-a.jpg"),
      http()
        .post("/api/me/photos")
        .set("Cookie", racer.cookie)
        .attach("file", await buildPlainJpeg(16, 16), "race-b.jpg"),
    ]);

    const statuses = [a.status, b.status].sort();
    // Without the owner-row lock both requests can pass the count check and
    // produce cap+1 photos; exactly one may win the slot.
    expect(statuses).toEqual([201, 409]);
    const conflict = statuses.includes(409) ? (a.status === 409 ? a : b) : null;
    expect(conflict?.body.code).toBe("conflict");

    // The loser's stored artifact is rolled back — exactly six files remain.
    expect(await storedPhotosFor(racer.userId)).toHaveLength(MAX_PHOTOS_PER_MEMBER);
  });

  it("keeps the photo when storage is unavailable (no half-delete) and reports storage_unavailable", async () => {
    const owner = await member(`owner-${Math.random().toString(36).slice(2)}@example.org`);
    const created = await http()
      .post("/api/me/photos")
      .set("Cookie", owner.cookie)
      .attach("file", await buildPlainJpeg(40, 30), "keep-me.jpg")
      .expect(201);

    // A service wired with a storage backend whose delete fails.
    const failingStorage: StorageDriver = {
      put: async () => undefined,
      get: async () => null,
      delete: async () => {
        throw new Error("storage offline");
      },
    };
    const service = new PhotosService(drizzle(pool, { schema }), failingStorage);

    const error: unknown = await service
      .deleteForOwner(owner.userId, created.body.id)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      code: "storage_unavailable",
    });

    // The row survives — no orphaned row pointing at live bytes, and the
    // member can retry once storage is back (driver deletes are idempotent).
    const { rows } = await pool.query(`SELECT 1 FROM photos WHERE id = $1`, [created.body.id]);
    expect(rows).toHaveLength(1);
    // And via HTTP the photo is still listed.
    const list = await http()
      .get("/api/me/photos")
      .set("Cookie", owner.cookie)
      .expect(200);
    expect(list.body).toHaveLength(1);
  });

  it("maps the pipeline's too-large rejection to the same payload_too_large code as multer", async () => {
    const submitter = await member(`submitter-${Math.random().toString(36).slice(2)}@example.org`);
    // Bypasses multer (which the M2 spec covers over HTTP) and feeds the
    // oversized buffer straight to the pipeline guard.
    const untouchedStorage: StorageDriver = {
      put: async () => {
        throw new Error("storage must not be touched for an oversized upload");
      },
      get: async () => null,
      delete: async () => undefined,
    };
    const service = new PhotosService(drizzle(pool, { schema }), untouchedStorage);

    const error: unknown = await service
      .upload({ id: submitter.userId }, { buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 1, 7) })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PayloadTooLargeException);
    expect((error as PayloadTooLargeException).getResponse()).toMatchObject({
      code: "payload_too_large",
    });
  });

  it("serves owner-only photo responses as private, no-store", async () => {
    const viewer = await member(`viewer-${Math.random().toString(36).slice(2)}@example.org`);
    const created = await http()
      .post("/api/me/photos")
      .set("Cookie", viewer.cookie)
      .attach("file", await buildPlainJpeg(24, 24), "cache-me.jpg")
      .expect(201);

    const bytes = await http()
      .get(`/api/me/photos/${created.body.id}`)
      .set("Cookie", viewer.cookie)
      .expect(200);
    expect(bytes.headers["cache-control"]).toBe("private, no-store");

    const list = await http().get("/api/me/photos").set("Cookie", viewer.cookie).expect(200);
    expect(list.headers["cache-control"]).toBe("private, no-store");
  });
});
