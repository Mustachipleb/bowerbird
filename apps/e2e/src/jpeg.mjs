// Tiny JPEG inspector for the e2e suite (no dependencies): proof that an
// upload was re-encoded — original EXIF (APP1) gone, served bytes at the
// resized dimensions.
/**
 * Inspect JPEG bytes.
 * @param {Uint8Array|Buffer} buf
 * @returns {{ magic: boolean, exif: boolean, width: number|null, height: number|null }}
 */
export function inspectJpeg(buf) {
  const view = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const magic = view[0] === 0xff && view[1] === 0xd8 && view[2] === 0xff;

  let exif = false;
  let width = null;
  let height = null;

  // Walk the marker segments until the compressed data (SOS) starts.
  let offset = 2;
  while (offset + 4 < view.length) {
    if (view[offset] !== 0xff) break; // lost sync — stop
    const marker = view[offset + 1];
    // Standalone markers (no length segment).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) break; // start of scan — everything after is entropy data

    const length = (view[offset + 2] << 8) | view[offset + 3];
    const segmentStart = offset + 4;

    if (marker === 0xe1) {
      // APP1: EXIF when it starts with "Exif\0\0" (XMP does not count here —
      // the pipeline strips all metadata anyway, and the fixture carries EXIF).
      if (
        segmentStart + 6 <= view.length &&
        view[segmentStart] === 0x45 && // E
        view[segmentStart + 1] === 0x78 && // x
        view[segmentStart + 2] === 0x69 && // i
        view[segmentStart + 3] === 0x66 && // f
        view[segmentStart + 4] === 0x00 &&
        view[segmentStart + 5] === 0x00
      ) {
        exif = true;
      }
    }

    // SOF0/SOF1/SOF2 (baseline/extended/progressive): dims live at +5/+7.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = (view[segmentStart + 1] << 8) | view[segmentStart + 2];
      width = (view[segmentStart + 3] << 8) | view[segmentStart + 4];
    }

    offset = segmentStart + length - 2;
  }

  return { magic, exif, width, height };
}
