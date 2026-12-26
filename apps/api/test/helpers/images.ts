import sharp from "sharp";

/**
 * Image fixtures for the integration suites.
 *
 * `buildJpegWithGpsExif` builds an input that really carries EXIF with a GPS
 * IFD — needed to prove, over HTTP, that stored photos are stripped of
 * location data (spec §4.1 "photos with EXIF stripping"). The EXIF block is
 * hand-built: a minimal little-endian TIFF (IFD0 → ExifIFD → GPS IFD with
 * latitude 52°30'0" N) wrapped in an APP1 segment and spliced into a
 * sharp-generated JPEG right after the SOI. JPEG segment lengths are
 * big-endian; the TIFF inside is little-endian.
 */
export function buildJpegWithGpsExif(): Promise<Buffer> {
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

  // GPS IFD @44: LatitudeRef ("N") + Latitude (52/1, 30/1, 0/1).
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

/** A plain, EXIF-free JPEG (sharp-generated). */
export function buildPlainJpeg(width = 64, height = 48): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 51, g: 102, b: 153 } },
  })
    .jpeg()
    .toBuffer();
}

/** A GIF — accepted by multer, rejected by the pipeline (format sniffing). */
export function buildGif(): Promise<Buffer> {
  return sharp({
    create: { width: 10, height: 10, channels: 3, background: "#ffffff" },
  })
    .gif()
    .toBuffer();
}
