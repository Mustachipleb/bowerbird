/**
 * Minimal CBOR encoder — just enough for the WebAuthn structures the tests
 * build (maps of small ints / negative ints / byte strings / text strings).
 * Hand-rolled on purpose: no extra dependency for test fixtures.
 */
export type CborValue =
  number | bigint | string | Uint8Array | readonly CborValue[] | ReadonlyMap<CborValue, CborValue>;

function writeHead(bytes: number[], majorType: number, value: number | bigint): void {
  const v = BigInt(value);
  if (v < 24n) {
    bytes.push((majorType << 5) | Number(v));
  } else if (v < 0x100n) {
    bytes.push((majorType << 5) | 24, Number(v));
  } else if (v < 0x10000n) {
    bytes.push((majorType << 5) | 25, Number((v >> 8n) & 0xffn), Number(v & 0xffn));
  } else if (v < 0x100000000n) {
    bytes.push(
      (majorType << 5) | 26,
      Number((v >> 24n) & 0xffn),
      Number((v >> 16n) & 0xffn),
      Number((v >> 8n) & 0xffn),
      Number(v & 0xffn),
    );
  } else {
    bytes.push(
      (majorType << 5) | 27,
      Number((v >> 56n) & 0xffn),
      Number((v >> 48n) & 0xffn),
      Number((v >> 40n) & 0xffn),
      Number((v >> 32n) & 0xffn),
      Number((v >> 24n) & 0xffn),
      Number((v >> 16n) & 0xffn),
      Number((v >> 8n) & 0xffn),
      Number(v & 0xffn),
    );
  }
}

export function cborEncode(value: CborValue): Uint8Array {
  const bytes: number[] = [];
  encode(value, bytes);
  return Uint8Array.from(bytes);
}

function encode(value: CborValue, bytes: number[]): void {
  if (typeof value === "number" || typeof value === "bigint") {
    const v = BigInt(value);
    if (v >= 0n) writeHead(bytes, 0, v);
    else writeHead(bytes, 1, -1n - v);
    return;
  }
  if (typeof value === "string") {
    const encoded = new TextEncoder().encode(value);
    writeHead(bytes, 3, BigInt(encoded.length));
    bytes.push(...encoded);
    return;
  }
  if (value instanceof Uint8Array) {
    writeHead(bytes, 2, BigInt(value.length));
    bytes.push(...value);
    return;
  }
  if (Array.isArray(value)) {
    writeHead(bytes, 4, BigInt(value.length));
    for (const item of value) encode(item, bytes);
    return;
  }
  if (value instanceof Map) {
    writeHead(bytes, 5, BigInt(value.size));
    for (const [k, v] of value) {
      encode(k, bytes);
      encode(v, bytes);
    }
    return;
  }
  throw new Error(`Cannot CBOR-encode: ${typeof value}`);
}
