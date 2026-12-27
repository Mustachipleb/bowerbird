import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Pool } from "pg";
import sharp from "sharp";

import { AppModule } from "../../src/app.module.js";
import { hashToken, newSessionToken } from "../../src/auth/sessions.service.js";
import { configureApp } from "../../src/configure-app.js";
import { MAX_PHOTOS_PER_MEMBER, MAX_UPLOAD_BYTES } from "../../src/photos/photo-pipeline.js";
import { photoSchema } from "@bowerbird/contracts";
import { prepareDatabase, testPool } from "../helpers/db.js";
import { buildGif, buildJpegWithGpsExif, buildPlainJpeg } from "../helpers/images.js";

/**
 * M2 bower integration tests — profiles + photos over real HTTP against a
 * real Postgres (full app stack, MAIL_MODE=memory, local photo storage in a
 * temp dir — both forced by test/setup-test-env.ts).
 *
 * Covers: session guards, empty-profile validity, section-wise update
 * semantics (undefined = untouched, null = clears), contract validation
 * (dealbreaker conditional rules, questionnaire caps), and the photo
 * pipeline end-to-end — including EXIF/GPS stripping proven on the bytes
 * that come back out of storage.
 */

describe("Bower: profiles + photos (integration)", () => {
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

  // --- fixtures & helpers ----------------------------------------------------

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
  const withSession = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    put: (url: string) => http().put(url).set("Cookie", cookie),
    post: (url: string) => http().post(url).set("Cookie", cookie),
    delete: (url: string) => http().delete(url).set("Cookie", cookie),
  });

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

  // --- profiles: auth ----------------------------------------------------------

  it("rejects profile reads/writes without a session (401 envelope)", async () => {
    await http().get("/api/me/profile").expect(401);
    await http().put("/api/me/profile").send({ city: "Amsterdam" }).expect(401);
    await http().get("/api/me/photos").expect(401);
    await http().post("/api/me/photos").expect(401);
  });

  // --- profiles: empty is valid ---------------------------------------------------

  let alice: { userId: string; cookie: string };

  beforeEach(async () => {
    alice = await member(`alice-${Math.random().toString(36).slice(2)}@example.org`);
  });

  it("GET /api/me/profile creates and returns an empty-but-valid profile", async () => {
    const res = await withSession(alice.cookie).get("/api/me/profile").expect(200);
    expect(res.body).toEqual({
      userId: alice.userId,
      gender: null,
      genderNote: null,
      pronouns: null,
      attraction: [],
      languages: [],
      intent: null,
      relationshipStyle: null,
      birthYear: null,
      city: null,
      bio: null,
      ageRangeMin: null,
      ageRangeMax: null,
      dealbreakers: {},
      questionnaire: {},
      updatedAt: expect.any(String),
    });

    // Idempotent: a second read returns the same row (no duplicates).
    const again = await withSession(alice.cookie).get("/api/me/profile").expect(200);
    expect(again.body.userId).toBe(alice.userId);
  });

  // --- profiles: section round-trips ------------------------------------------

  it("round-trips the identity section (gender/pronouns/attraction)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        gender: "nonbinary",
        genderNote: "agender, she/her occasionally",
        pronouns: "they/them",
        attraction: ["women", "nonbinary_people"],
      })
      .expect(200);
    expect(res.body).toMatchObject({
      gender: "nonbinary",
      genderNote: "agender, she/her occasionally",
      pronouns: "they/them",
      attraction: ["women", "nonbinary_people"],
    });
  });

  it("round-trips spoken languages (M3, declared-only matching input)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ languages: ["nl", "fr"] })
      .expect(200);
    expect(res.body.languages).toEqual(["nl", "fr"]);

    // Clearing means [] (undeclared — matching falls back to the locale),
    // never NULL: the stored shape is always an array.
    const cleared = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ languages: null })
      .expect(200);
    expect(cleared.body.languages).toEqual([]);
  });

  it("rejects invalid spoken languages (empty, duplicate, unknown)", async () => {
    for (const bad of [[], ["nl", "nl"], ["de"], ["nl", "fr", "en", "nl"]]) {
      const res = await withSession(alice.cookie)
        .put("/api/me/profile")
        .send({ languages: bad })
        .expect(400);
      expect(res.body.code).toBe("validation_failed");
    }
  });

  it("round-trips the looking-for section (intent/style/birth year/city/bio/ages)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        intent: "relationship",
        relationshipStyle: "monogamous",
        birthYear: 1994,
        city: "Nijmegen",
        bio: "Bookshops, long walks, terrible puns.",
        ageRangeMin: 28,
        ageRangeMax: 45,
      })
      .expect(200);
    expect(res.body).toMatchObject({
      intent: "relationship",
      relationshipStyle: "monogamous",
      birthYear: 1994,
      city: "Nijmegen",
      bio: "Bookshops, long walks, terrible puns.",
      ageRangeMin: 28,
      ageRangeMax: 45,
    });
  });

  it("round-trips dealbreakers + questionnaire (values, no ranking)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        dealbreakers: {
          children: { position: "dont_want" },
          smoking: { habit: "occasional", willingToQuit: true, partner: "no_preference" },
          faith: { practice: "spiritual_not_religious", partner: "open_to_different_faith" },
          politics: {
            engagement: "interested",
            partner: "open_to_different_views_moderate",
          },
          relationshipStyle: { requirement: "must_be_same" },
        },
        questionnaire: {
          // Five picks, order preserved, no ranking field anywhere.
          values: ["honesty", "curiosity", "nature", "humor", "loyalty"],
          paceCard: { meetingPace: "chat_first", messagingRhythm: "daily", dateStyle: "low_key" },
        },
      })
      .expect(200);
    expect(res.body.dealbreakers).toEqual({
      children: { position: "dont_want" },
      smoking: { habit: "occasional", willingToQuit: true, partner: "no_preference" },
      faith: { practice: "spiritual_not_religious", partner: "open_to_different_faith" },
      politics: {
        engagement: "interested",
        partner: "open_to_different_views_moderate",
      },
      relationshipStyle: { requirement: "must_be_same" },
    });
    expect(res.body.questionnaire.values).toEqual([
      "honesty",
      "curiosity",
      "nature",
      "humor",
      "loyalty",
    ]);
    expect(res.body.questionnaire.paceCard).toEqual({
      meetingPace: "chat_first",
      messagingRhythm: "daily",
      dateStyle: "low_key",
    });
  });

  // --- profiles: section-wise semantics ----------------------------------------

  it("leaves untouched sections alone (undefined = not sent)", async () => {
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ gender: "woman", pronouns: "she/her", city: "Utrecht" })
      .expect(200);

    // Save only the city — identity must survive.
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ city: "Nijmegen" })
      .expect(200);
    expect(res.body).toMatchObject({ gender: "woman", pronouns: "she/her", city: "Nijmegen" });
  });

  it("clears fields sent as null (and keeps structured fields empty, not NULL)", async () => {
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        gender: "man",
        pronouns: "he/him",
        attraction: ["men"],
        languages: ["nl"],
        city: "Utrecht",
      })
      .expect(200);

    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ pronouns: null, attraction: null, languages: null, city: null })
      .expect(200);
    expect(res.body).toMatchObject({ pronouns: null, attraction: [], languages: [], city: null });
    // Untouched field survives the clear.
    expect(res.body.gender).toBe("man");
  });

  // --- profiles: validation ------------------------------------------------------

  it("rejects duplicate attraction options (400, field-scoped envelope)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ attraction: ["women", "women"] })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
    expect(res.body.fields.attraction).toBeDefined();
  });

  it("rejects an inverted age range (400)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ ageRangeMin: 45, ageRangeMax: 28 })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
  });

  it("rejects an inversion created across partial PUTs (merged check, audit F6)", async () => {
    // Start from a clean pair, then store only the max…
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ ageRangeMin: null, ageRangeMax: 30 })
      .expect(200);

    // …and invert it with a second, partial PUT: the schema only sees one
    // bound here, so the service validates the merged state against the
    // stored row and answers the same field-scoped envelope.
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ ageRangeMin: 40 })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
    expect(res.body.fields.ageRangeMin[0].params.rule).toBe("ageRangeOrder");

    // The rejected partial PUT never landed: the stored pair is untouched.
    const profile = await withSession(alice.cookie).get("/api/me/profile").expect(200);
    expect(profile.body.ageRangeMin).toBeNull();
    expect(profile.body.ageRangeMax).toBe(30);
  });

  it("rejects willingToQuit for non-occasional smokers (conditional rule)", async () => {
    const res = await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        dealbreakers: { smoking: { habit: "non_smoker", willingToQuit: true } },
      })
      .expect(400);
    expect(res.body.code).toBe("validation_failed");
    expect(res.body.fields["dealbreakers.smoking.willingToQuit"]).toBeDefined();
  });

  it("rejects birth years that are impossible or under 18", async () => {
    const currentYear = new Date().getFullYear();
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ birthYear: currentYear })
      .expect(400);
    await withSession(alice.cookie).put("/api/me/profile").send({ birthYear: 1899 }).expect(400);
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ birthYear: currentYear - 18 })
      .expect(200);
  });

  it("rejects unknown enum values and more than five questionnaire values", async () => {
    await withSession(alice.cookie).put("/api/me/profile").send({ gender: "catwoman" }).expect(400);
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({
        questionnaire: {
          values: ["honesty", "loyalty", "kindness", "humor", "curiosity", "creativity"],
        },
      })
      .expect(400);
    await withSession(alice.cookie)
      .put("/api/me/profile")
      .send({ questionnaire: { values: ["not_a_value"] } })
      .expect(400);
  });

  // --- photos: auth + basics ------------------------------------------------------

  it("rejects photo uploads without a file (400)", async () => {
    const res = await withSession(alice.cookie).post("/api/me/photos").expect(400);
    expect(res.body.code).toBe("validation_failed");
  });

  it("uploads a photo, returns contract metadata, and serves the bytes", async () => {
    const jpeg = await buildPlainJpeg(2000, 1000);
    const created = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", jpeg, "holiday.jpg")
      .expect(201);
    const photo = photoSchema.parse(created.body);

    // Re-encoded: longest edge capped, never enlarged.
    expect(photo.width).toBe(1600);
    expect(photo.height).toBe(800);
    expect(photo.contentType).toBe("image/jpeg");
    expect(photo.sizeBytes).toBeGreaterThan(0);

    // Bytes come back out of storage through the owner-only endpoint.
    const fetched = await withSession(alice.cookie)
      .get(`/api/me/photos/${photo.id}`)
      .expect(200)
      .buffer();
    const bytes = fetched.body as Buffer;
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));

    // Storage key is server-generated under photos/<userId>/.
    const files = await storedPhotosFor(alice.userId);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/);
  });

  it("strips EXIF/GPS from stored photos (proved on the served bytes)", async () => {
    const withExif = await buildJpegWithGpsExif();
    // Premise: the upload really carries EXIF.
    expect((await sharp(withExif).metadata()).exif).toBeInstanceOf(Buffer);

    const created = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", withExif, "exif.jpg")
      .expect(201);

    const fetched = await withSession(alice.cookie)
      .get(`/api/me/photos/${created.body.id}`)
      .expect(200)
      .buffer();
    const bytes = fetched.body as Buffer;

    const meta = await sharp(bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe("jpeg");
    // Belt and braces: the Exif marker must not appear anywhere in the bytes.
    expect(bytes.includes(Buffer.from("Exif\0\0", "binary"))).toBe(false);
  });

  it("rejects non-image payloads: GIF (415), garbage (400), >10MB (413)", async () => {
    const gif = await buildGif();
    const gifRes = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", gif, "animation.gif")
      .expect(415);
    expect(gifRes.body.code).toBe("unsupported_media_type");

    await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", Buffer.from("definitely not an image"), "note.txt")
      .expect(400);

    const huge = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", Buffer.alloc(MAX_UPLOAD_BYTES + 1, 7), "huge.jpg")
      .expect(413);
    // Multer's limit error, transformed by the platform adapter and
    // normalized into the contract envelope by the global filter.
    expect(huge.body.code).toBe("payload_too_large");
    expect(typeof huge.body.message).toBe("string");
  });

  it("rejects a malformed photo id (400) and hides other members' photos (404)", async () => {
    const bob = await member(`bob-${Math.random().toString(36).slice(2)}@example.org`);

    await withSession(alice.cookie).get("/api/me/photos/not-a-uuid").expect(400);

    // Bob uploads a photo; alice must not see or delete it.
    const created = await withSession(bob.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(32, 32), "bob.jpg")
      .expect(201);

    await withSession(alice.cookie).get(`/api/me/photos/${created.body.id}`).expect(404);
    await withSession(alice.cookie).delete(`/api/me/photos/${created.body.id}`).expect(404);

    // …while bob still can.
    await withSession(bob.cookie).get(`/api/me/photos/${created.body.id}`).expect(200);

    // Alice's own list stays empty — lists are owner-scoped.
    const list = await withSession(alice.cookie).get("/api/me/photos").expect(200);
    expect(list.body).toEqual([]);
  });

  it("deletes a photo (204): row gone, bytes gone, re-read 404s", async () => {
    const created = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(40, 30), "bye.jpg")
      .expect(201);
    expect(await storedPhotosFor(alice.userId)).toHaveLength(1);

    await withSession(alice.cookie).delete(`/api/me/photos/${created.body.id}`).expect(204);

    expect(await storedPhotosFor(alice.userId)).toHaveLength(0);
    await withSession(alice.cookie).get(`/api/me/photos/${created.body.id}`).expect(404);
  });

  it("enforces the photo cap: 6 allowed, 7th conflicts (409)", async () => {
    for (let i = 0; i < MAX_PHOTOS_PER_MEMBER; i++) {
      await withSession(alice.cookie)
        .post("/api/me/photos")
        .attach("file", await buildPlainJpeg(16, 16), `p${i}.jpg`)
        .expect(201);
    }
    const list = await withSession(alice.cookie).get("/api/me/photos").expect(200);
    expect(list.body).toHaveLength(MAX_PHOTOS_PER_MEMBER);

    const res = await withSession(alice.cookie)
      .post("/api/me/photos")
      .attach("file", await buildPlainJpeg(16, 16), "one-too-many.jpg")
      .expect(409);
    expect(res.body.code).toBe("conflict");
  });
});
