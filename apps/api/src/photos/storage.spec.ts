import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

import { LocalDiskDriver, S3Driver, photoStorageKey } from "./storage.js";

describe("LocalDiskDriver", () => {
  let root: string;
  let driver: LocalDiskDriver;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "bowerbird-storage-"));
    driver = new LocalDiskDriver(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("round-trips bytes under a generated key, creating directories", async () => {
    const key =
      "photos/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg";
    await driver.put(key, Buffer.from("fake-jpeg-bytes"));
    expect(await driver.get(key)).toEqual(Buffer.from("fake-jpeg-bytes"));
  });

  it("returns null for missing keys instead of throwing", async () => {
    expect(await driver.get("photos/missing/missing.jpg")).toBeNull();
  });

  it("deletes idempotently", async () => {
    await driver.put("a/b.jpg", Buffer.from("x"));
    await driver.delete("a/b.jpg");
    expect(await driver.get("a/b.jpg")).toBeNull();
    await expect(driver.delete("a/b.jpg")).resolves.toBeUndefined();
  });

  it("refuses keys that escape the root (path traversal)", async () => {
    await expect(driver.put("../escape.jpg", Buffer.from("x"))).rejects.toThrow(/escapes/);
    await expect(driver.get("../../etc/passwd")).rejects.toThrow(/escapes/);
  });
});

describe("photoStorageKey", () => {
  it("is server-generated: photos/<userId>/<uuid>.jpg", () => {
    const userId = "11111111-1111-1111-1111-111111111111";
    const key = photoStorageKey(userId);
    expect(key).toMatch(
      /^photos\/11111111-1111-1111-1111-111111111111\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/,
    );
    // Two calls never collide.
    expect(photoStorageKey(userId)).not.toBe(key);
  });
});

/**
 * S3Driver against a fake S3 client (audit F6: the driver had no unit
 * coverage). The commands are the real SDK command instances — only the
 * transport is faked — so the assertions check exactly what would go on the
 * wire: bucket, key, body, content type.
 */
describe("S3Driver", () => {
  const BUCKET = "bowerbird-test";
  const KEY = "photos/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg";

  function fakeClient(overrides: { getError?: Error; getObject?: unknown } = {}) {
    const sent: unknown[] = [];
    const client = {
      send: async (command: unknown) => {
        sent.push(command);
        if (command instanceof GetObjectCommand) {
          if (overrides.getError !== undefined) throw overrides.getError;
          return overrides.getObject ?? { Body: undefined };
        }
        return {};
      },
    };
    return { client: client as unknown as S3Client, sent };
  }

  it("puts the bytes with the shared bucket, the server-generated key and the JPEG content type", async () => {
    const { client, sent } = fakeClient();
    const body = Buffer.from("fake-jpeg-bytes");

    await new S3Driver(client, BUCKET).put(KEY, body);

    expect(sent).toHaveLength(1);
    const command = sent[0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({ Bucket: BUCKET, Key: KEY, ContentType: "image/jpeg" });
    expect(Buffer.from(command.input.Body as Uint8Array)).toEqual(body);
  });

  it("gets the stored bytes back out of the object stream", async () => {
    const { client } = fakeClient({
      getObject: {
        Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) },
      },
    });

    const bytes = await new S3Driver(client, BUCKET).get(KEY);
    expect(bytes).toEqual(Buffer.from([1, 2, 3]));
  });

  it("returns null for a missing object (no Body) and for NoSuchKey", async () => {
    expect(await new S3Driver(fakeClient().client, BUCKET).get(KEY)).toBeNull();

    const notFound = fakeClient({ getError: Object.assign(new Error("missing"), { name: "NoSuchKey" }) });
    expect(await new S3Driver(notFound.client, BUCKET).get(KEY)).toBeNull();
  });

  it("rethrows storage failures that are not 'missing'", async () => {
    const { client } = fakeClient({ getError: new Error("connection reset") });
    await expect(new S3Driver(client, BUCKET).get(KEY)).rejects.toThrow("connection reset");
  });

  it("deletes with the shared bucket and key (idempotent by contract)", async () => {
    const { client, sent } = fakeClient();

    await new S3Driver(client, BUCKET).delete(KEY);
    await new S3Driver(client, BUCKET).delete(KEY);

    expect(sent).toHaveLength(2);
    for (const command of sent) {
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect((command as DeleteObjectCommand).input).toMatchObject({ Bucket: BUCKET, Key: KEY });
    }
  });
});
