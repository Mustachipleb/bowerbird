import sharp from "sharp";

import {
  MAX_PHOTO_EDGE_PX,
  MAX_UPLOAD_BYTES,
  PHOTO_OUTPUT_CONTENT_TYPE,
  PhotoUploadError,
  processPhotoUpload,
} from "./photo-pipeline.js";

/**
 * The EXIF-stripping tests need an input that actually carries EXIF with a
 * GPS IFD — so we build one by hand: a minimal little-endian TIFF
 * (IFD0 → ExifIFD → GPS IFD with latitude 52°30'0" N), wrapped in an APP1
 * segment and spliced into a sharp-generated JPEG right after the SOI.
 */
function buildJpegWithGpsExif(): Promise<Buffer> {
  const tiff = Buffer.alloc(88);
  tiff.write("II", 0, "ascii"); // little-endian
  tiff.writeUInt16LE(42, 2); // TIFF magic
  tiff.writeUInt32LE(8, 4); // IFD0 at offset 8

  // IFD0 @8: one entry — ExifIFD pointer (tag 0x8769) → offset 26.
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8769, 10);
  tiff.writeUInt16LE(4, 12); // LONG
  tiff.writeUInt32LE(1, 14); // count
  tiff.writeUInt32LE(26, 18); // value: ExifIFD offset
  tiff.writeUInt32LE(0, 22); // next IFD: none

  // ExifIFD @26: one entry — GPS IFD pointer (tag 0x8825) → offset 44.
  tiff.writeUInt16LE(1, 26);
  tiff.writeUInt16LE(0x8825, 28);
  tiff.writeUInt16LE(4, 30);
  tiff.writeUInt32LE(1, 32);
  tiff.writeUInt32LE(44, 36);
  tiff.writeUInt32LE(0, 40);

  // GPS IFD @44: two entries — LatitudeRef (ASCII "N") @74, Latitude (3
  // RATIONALs: 52/1, 30/1, 0/1) @76.
  tiff.writeUInt16LE(2, 44);
  tiff.writeUInt16LE(0x0001, 46); // GPSLatitudeRef
  tiff.writeUInt16LE(2, 48); // ASCII
  tiff.writeUInt32LE(2, 50); // count
  tiff.write("N\0", 54, "binary"); // inline value (fits the 4-byte slot)
  tiff.writeUInt16LE(0x0002, 58); // GPSLatitude
  tiff.writeUInt16LE(5, 60); // RATIONAL
  tiff.writeUInt32LE(3, 62); // count
  tiff.writeUInt32LE(76, 66); // value: offset of the rationals
  tiff.writeUInt32LE(0, 70);

  tiff.write("N\0", 74, "binary");
  tiff.writeUInt32LE(52, 76);
  tiff.writeUInt32LE(30, 80);
  tiff.writeUInt32LE(0, 84);

  const exifPayload = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1]),
    (() => {
      // JPEG segment lengths are big-endian (the TIFF inside is little-endian).
      const len = Buffer.alloc(2);
      len.writeUInt16BE(exifPayload.length + 2);
      return len;
    })(),
    exifPayload,
  ]);

  return sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 120, g: 60, b: 30 } },
  })
    .jpeg()
    .toBuffer()
    .then((base) => Buffer.concat([base.subarray(0, 2), app1, base.subarray(2)]));
}

describe("processPhotoUpload (EXIF stripping + caps, architecture §4)", () => {
  it("strips EXIF — including a GPS IFD — from the stored artifact", async () => {
    const withExif = await buildJpegWithGpsExif();

    // Premise: the input really carries EXIF with a GPS IFD.
    const inMeta = await sharp(withExif).metadata();
    expect(inMeta.exif).toBeInstanceOf(Buffer);
    expect(inMeta.exif!.length).toBeGreaterThan(0);

    const out = await processPhotoUpload(withExif);
    const outMeta = await sharp(out.body).metadata();
    expect(outMeta.exif).toBeUndefined();
    expect(out.body.includes(Buffer.from("Exif\0\0", "binary"))).toBe(false);
  });

  it("caps the longest edge and never enlarges", async () => {
    const big = await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: "#336699" },
    })
      .jpeg()
      .toBuffer();
    const out = await processPhotoUpload(big);
    expect(out.width).toBe(MAX_PHOTO_EDGE_PX);
    expect(out.height).toBe(Math.round((2000 / 3000) * MAX_PHOTO_EDGE_PX));

    const small = await sharp({
      create: { width: 100, height: 80, channels: 3, background: "#336699" },
    })
      .jpeg()
      .toBuffer();
    const outSmall = await processPhotoUpload(small);
    expect(outSmall.width).toBe(100);
    expect(outSmall.height).toBe(80);
  });

  it("accepts jpeg, png and webp; re-encodes to JPEG", async () => {
    for (const format of ["jpeg", "png", "webp"] as const) {
      const input = await sharp({
        create: { width: 40, height: 30, channels: 3, background: "#993366" },
      })
        .toFormat(format)
        .toBuffer();
      const out = await processPhotoUpload(input);
      expect(PHOTO_OUTPUT_CONTENT_TYPE).toBe("image/jpeg");
      const meta = await sharp(out.body).metadata();
      expect(meta.format).toBe("jpeg");
    }
  });

  it("rejects other image types (sniffed, not header-trusted)", async () => {
    const gif = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#ffffff" },
    })
      .gif()
      .toBuffer();
    await expect(processPhotoUpload(gif)).rejects.toThrow(PhotoUploadError);
    await expect(processPhotoUpload(gif)).rejects.toMatchObject({ code: "unsupported_type" });
  });

  it("rejects garbage as unreadable", async () => {
    await expect(processPhotoUpload(Buffer.from("definitely not an image"))).rejects.toMatchObject({
      code: "unreadable",
    });
    await expect(processPhotoUpload(Buffer.alloc(0))).rejects.toMatchObject({
      code: "unreadable",
    });
  });

  it("rejects oversized uploads before decoding", async () => {
    await expect(processPhotoUpload(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toMatchObject({
      code: "too_large",
    });
  });
});
