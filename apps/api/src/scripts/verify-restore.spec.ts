import { describe, expect, it } from "@jest/globals";

import { findMissingPhotos, parseArgs } from "./verify-restore.js";

/**
 * The restore-drill verification contract (TODO P4-5): the drill script
 * relies on (a) strict argument parsing and (b) the pure photo-file check
 * (the disk-touching part is `fs.existsSync` by default, injectable here).
 */
describe("verify-restore parseArgs", () => {
  it("parses a full invocation", () => {
    expect(
      parseArgs([
        "--database-url",
        "postgresql://bowerbird:bowerbird@localhost:5432/bowerbird_drill",
        "--photos-dir",
        "/tmp/restored-photos",
      ]),
    ).toEqual({
      databaseUrl: "postgresql://bowerbird:bowerbird@localhost:5432/bowerbird_drill",
      photosDir: "/tmp/restored-photos",
    });
  });

  it("allows --database-url on its own (photo check optional)", () => {
    expect(parseArgs(["--database-url", "postgresql://h/db"])).toEqual({
      databaseUrl: "postgresql://h/db",
      photosDir: null,
    });
  });

  it("keeps the refusals intact", () => {
    expect(() => parseArgs(["--database-url"])).toThrow(/requires a value/);
    expect(() => parseArgs(["--photos-dir"])).toThrow(/requires a value/);
    expect(() => parseArgs(["--nope"])).toThrow(/Unknown argument/);
  });
});

describe("findMissingPhotos", () => {
  const dir = "/restored/photos";

  it("returns nothing when every file exists", () => {
    const keys = ["photos/u1/a.jpg", "photos/u1/b.jpg"];
    expect(findMissingPhotos(keys, dir, (p) => p.startsWith(dir))).toEqual([]);
  });

  it("reports keys whose files are missing", () => {
    const keys = ["photos/u1/a.jpg", "photos/u1/MISSING.jpg", "photos/u2/b.jpg"];
    const missing = findMissingPhotos(keys, dir, (p) => !p.includes("MISSING"));
    expect(missing).toEqual(["photos/u1/MISSING.jpg"]);
  });

  it("joins the key onto the photos directory", () => {
    // The storage key is relative to STORAGE_LOCAL_DIR; the restored
    // directory takes the same role, so the join must use path.join.
    const joined: string[] = [];
    findMissingPhotos(["photos/u1/a.jpg"], dir, (p) => {
      joined.push(p);
      return true;
    });
    expect(joined).toEqual([`${dir}/photos/u1/a.jpg`]);
  });

  it("treats an empty photos table as verified", () => {
    expect(findMissingPhotos([], dir, () => false)).toEqual([]);
  });
});