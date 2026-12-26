import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign as signDer,
  type KeyObject,
} from "node:crypto";

import { cborEncode } from "./cbor.js";

/**
 * Synthetic WebAuthn credentials for server-side integration tests — no
 * browser or authenticator needed.
 *
 * We build real, spec-shaped artifacts that @simplewebauthn/server will
 * fully verify:
 * - registration: fmt="none" attestation with a genuine ES256 (P-256) COSE
 *   public key and correct authenticator/client data hashing;
 * - authentication: a real ES256 assertion signature over
 *   authenticatorData || SHA-256(clientDataJSON).
 *
 * This exercises our service wiring end-to-end; the cryptographic heavy
 * lifting is the library's job (and the browser's, in production).
 */

export function b64url(bytes: Uint8Array | Buffer): string {
  return Buffer.from(bytes).toString("base64url");
}

/** COSE public key for an ES256 (P-256) JWK: {1:2, 3:-7, -1:1, -2:x, -3:y}. */
function coseEs256PublicKey(jwk: { x?: string; y?: string }): Uint8Array {
  const x = new Uint8Array(Buffer.from(jwk.x ?? "", "base64url"));
  const y = new Uint8Array(Buffer.from(jwk.y ?? "", "base64url"));
  return cborEncode(
    new Map<number | Uint8Array, number | Uint8Array>([
      [1, 2], // kty: EC2
      [3, -7], // alg: ES256
      [-1, 1], // curve: P-256
      [-2, x],
      [-3, y],
    ]),
  );
}

export interface RegistrationOptionsInput {
  /** base64url challenge string from the server's options response. */
  challenge: string;
  origin: string;
  rpId: string;
}

export interface SyntheticCredential {
  /** JSON payload shaped like navigator.credentials.create() output. */
  payload: Record<string, unknown>;
  credentialId: string;
  /** Private key for later assertions (ES256, DER signatures). */
  privateKey: KeyObject;
}

/** Build a fmt="none" registration credential (valid attestation object). */
export function buildRegistrationCredential(input: RegistrationOptionsInput): SyntheticCredential {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const jwk = publicKey.export({ format: "jwk" }) as { x?: string; y?: string };

  const credentialId = randomBytes(16);
  const rpIdHash = createHash("sha256").update(input.rpId, "utf8").digest();

  // Flags: UP (0x01) | UV (0x04) | AT (0x40) — user present, verified,
  // attested credential data included.
  const flags = Uint8Array.from([0x45]);
  const signCount = Uint8Array.from([0, 0, 0, 0]);
  const aaguid = new Uint8Array(16);
  const credIdLen = Uint8Array.from([
    (credentialId.length >> 8) & 0xff,
    credentialId.length & 0xff,
  ]);
  const coseKey = coseEs256PublicKey(jwk);

  const authenticatorData = concatBytes(
    rpIdHash,
    flags,
    signCount,
    aaguid,
    credIdLen,
    credentialId,
    coseKey,
  );

  const clientDataJSON = new TextEncoder().encode(
    JSON.stringify({
      type: "webauthn.create",
      challenge: input.challenge,
      origin: input.origin,
      crossOrigin: false,
    }),
  );

  // fmt "none": empty attestation statement (no signature to verify).
  // The attestation object carries fmt + attStmt + authData (WebAuthn §6.1).
  // NOTE: "fmt" is a CBOR *text* string — pass the plain string, not bytes.
  const attestationObject = cborEncode(
    new Map<string, Uint8Array | string>([
      ["fmt", "none"],
      ["attStmt", new Uint8Array(0)],
      ["authData", authenticatorData],
    ]),
  );

  return {
    credentialId: b64url(credentialId),
    privateKey,
    payload: {
      id: b64url(credentialId),
      rawId: b64url(credentialId),
      type: "public-key",
      clientExtensionResults: {},
      response: {
        attestationObject: b64url(attestationObject),
        clientDataJSON: b64url(clientDataJSON),
      },
    },
  };
}

export interface AssertionInput {
  challenge: string;
  origin: string;
  rpId: string;
  credentialId: string;
  privateKey: KeyObject;
  signCount?: number;
  /**
   * User Verified flag in the assertion (default true). Set false to
   * simulate an authenticator without UV (e.g. a plain security key) —
   * the server must still accept it, because login options advertise
   * userVerification: "preferred".
   */
  userVerified?: boolean;
}

/** Build a signed webauthn.get assertion (ES256, DER — what COSE expects). */
export function buildAuthenticationAssertion(input: AssertionInput): Record<string, unknown> {
  const rpIdHash = createHash("sha256").update(input.rpId, "utf8").digest();

  // Flags: UP (0x01) | UV (0x04); no attested data on assertions.
  const flags = Uint8Array.from([input.userVerified === false ? 0x01 : 0x05]);
  const count = input.signCount ?? 0;
  const signCount = Uint8Array.from([
    (count >>> 24) & 0xff,
    (count >>> 16) & 0xff,
    (count >>> 8) & 0xff,
    count & 0xff,
  ]);

  const authenticatorData = concatBytes(rpIdHash, flags, signCount);
  const clientDataJSON = new TextEncoder().encode(
    JSON.stringify({
      type: "webauthn.get",
      challenge: input.challenge,
      origin: input.origin,
      crossOrigin: false,
    }),
  );

  // WebAuthn assertion signature base: authenticatorData || SHA-256(clientDataJSON)
  const clientDataHash = createHash("sha256").update(clientDataJSON).digest();
  const signature = signDer(
    "sha256",
    concatBytes(new Uint8Array(authenticatorData), clientDataHash),
    { key: input.privateKey, dsaEncoding: "der" },
  );

  return {
    id: input.credentialId,
    rawId: input.credentialId,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: b64url(clientDataJSON),
      authenticatorData: b64url(authenticatorData),
      signature: b64url(new Uint8Array(signature)),
      userHandle: null,
    },
  };
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
