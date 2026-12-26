import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { LocalDiskDriver, photoStorageKey } from "./storage.js";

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
