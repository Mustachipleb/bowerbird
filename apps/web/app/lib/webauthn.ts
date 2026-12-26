/**
 * WebAuthn browser-side helpers: convert between the API's base64url JSON
 * and the ArrayBuffer shapes `navigator.credentials` expects, and back.
 *
 * The server (SimpleWebAuthn) owns verification; this file only shuttles
 * bytes between the wire format and the WebAuthn API. Kept dependency-free
 * and unit-testable under happy-dom.
 */

export function base64UrlToBuffer(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Registration options JSON (from the API) → navigator.credentials.create input. */
export function toCreationOptions(json: {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: "public-key"; alg: number }[];
  timeout?: number;
  excludeCredentials?: { id: string; type: "public-key" }[];
}): PublicKeyCredentialCreationOptions {
  return {
    ...json,
    challenge: base64UrlToBuffer(json.challenge),
    user: { ...json.user, id: base64UrlToBuffer(json.user.id) },
    excludeCredentials: json.excludeCredentials?.map((cred) => ({
      ...cred,
      id: base64UrlToBuffer(cred.id),
    })),
  };
}

/** Authentication options JSON (from the API) → navigator.credentials.get input. */
export function toRequestOptions(json: {
  challenge: string;
  rpId?: string;
  allowCredentials?: { id: string; type: "public-key"; transports?: AuthenticatorTransport[] }[];
  timeout?: number;
  userVerification?: "required" | "preferred" | "discouraged";
}): PublicKeyCredentialRequestOptions {
  return {
    ...json,
    challenge: base64UrlToBuffer(json.challenge),
    allowCredentials: json.allowCredentials?.map((cred) => ({
      ...cred,
      id: base64UrlToBuffer(cred.id),
    })),
  };
}

/**
 * A credential from navigator.credentials.create() → the API's verify body.
 * The envelope is deliberately permissive server-side (SimpleWebAuthn does
 * the real verification); we send id + base64url attestation bytes.
 *
 * WebAuthn L4 exposes the bytes as read-only properties (`attestationObject`,
 * `clientDataJSON`); older drafts had getAttestationObject()/getClientDataJSON()
 * methods. The property-first access matches the current spec and TS DOM lib;
 * the guard below turns a legacy-only implementation into a clean error.
 */
export function registrationToPayload(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAttestationResponse)) {
    throw new Error("Unexpected credential type from the authenticator");
  }
  const attestationObject = response.attestationObject;
  const clientDataJSON = response.clientDataJSON;
  if (!(attestationObject instanceof ArrayBuffer) || !(clientDataJSON instanceof ArrayBuffer)) {
    throw new Error("This browser's WebAuthn implementation is not supported");
  }
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: {},
    response: {
      attestationObject: bufferToBase64Url(attestationObject),
      clientDataJSON: bufferToBase64Url(clientDataJSON),
    },
  };
}

/**
 * A credential from navigator.credentials.get() → the API's verify body.
 * Same WebAuthn-L4 read-only-property note as {@link registrationToPayload}.
 * `signature` is mandatory (SimpleWebAuthn rejects assertions without it);
 * `userHandle` is optional and goes out only when the authenticator
 * returned one.
 */
export function assertionToPayload(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAssertionResponse)) {
    throw new Error("Unexpected credential type from the authenticator");
  }
  const authenticatorData = response.authenticatorData;
  const clientDataJSON = response.clientDataJSON;
  const signature = response.signature;
  if (
    !(authenticatorData instanceof ArrayBuffer) ||
    !(clientDataJSON instanceof ArrayBuffer) ||
    !(signature instanceof ArrayBuffer)
  ) {
    throw new Error("This browser's WebAuthn implementation is not supported");
  }
  const userHandle = response.userHandle;
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: {},
    response: {
      authenticatorData: bufferToBase64Url(authenticatorData),
      clientDataJSON: bufferToBase64Url(clientDataJSON),
      signature: bufferToBase64Url(signature),
      ...(userHandle instanceof ArrayBuffer ? { userHandle: bufferToBase64Url(userHandle) } : {}),
    },
  };
}
