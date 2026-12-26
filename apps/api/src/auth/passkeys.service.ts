import { randomBytes } from "node:crypto";

import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { and, eq } from "drizzle-orm";

import type { Env } from "../config/env.js";
import { DB, type Database } from "../db/db.module.js";
import { users, webauthnCredentials, type User } from "../db/schema.js";

/**
 * WebAuthn passkeys via SimpleWebAuthn (architecture §4: no passwords, no
 * OAuth; passkeys are an optional add-on — magic link remains primary).
 *
 * Challenges are kept in-process with a 5-minute TTL: fine for the
 * single-instance beta (and for tests); a shared store is a TODO only if the
 * API ever runs multi-instance before M6 hardening.
 */

const CHALLENGE_TTL_MS = 5 * 60_000;

/** Postgres uuid shape — anything else must not reach a uuid comparison. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface StoredChallenge {
  value: string;
  /** Bound identity: user id (registration) or email (login). */
  subject: string;
  expiresAt: number;
}

export class PasskeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasskeyError";
  }
}

@Injectable()
export class PasskeysService {
  private readonly challenges = new Map<string, StoredChallenge>();
  private readonly rpName: string;
  private readonly rpID: string;
  private readonly expectedOrigin: string;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.rpName = config.get("WEBAUTHN_RP_NAME", { infer: true });
    const webAppUrl = config.get("WEB_APP_URL", { infer: true });
    // Relying-party id: explicit env, else the public app hostname.
    this.rpID = config.get("WEBAUTHN_RP_ID", { infer: true }) ?? new URL(webAppUrl).hostname;
    this.expectedOrigin = webAppUrl;
  }

  // --- Registration (authenticated user adds a passkey) ---------------------

  /**
   * Step 1: options for navigator.credentials.create(). The server-side
   * challenge is stored under an id the client must echo back at verify time.
   */
  async createRegistrationChallenge(
    userId: string,
  ): Promise<{ challengeId: string; options: unknown }> {
    const user = await this.findUser(userId);
    const existing = await this.db
      .select({ credentialId: webauthnCredentials.credentialId })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, userId));

    const options = await generateRegistrationOptions({
      rpName: this.rpName,
      rpID: this.rpID,
      userID: new TextEncoder().encode(userId),
      userName: user.email,
      userDisplayName: user.email,
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
      excludeCredentials: existing.map((c) => ({ id: c.credentialId })),
    });

    const challengeId = this.storeChallenge(options.challenge, userId);
    return { challengeId, options };
  }

  async completeRegistration(
    userId: string,
    challengeId: string,
    response: RegistrationResponseJSON,
  ): Promise<void> {
    const challenge = this.takeChallenge(challengeId, userId);
    let result: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: this.expectedOrigin,
        expectedRPID: this.rpID,
      });
    } catch (err) {
      throw new PasskeyError(`Registration verification failed: ${(err as Error).message}`);
    }
    if (!result.verified || result.registrationInfo === undefined) {
      throw new PasskeyError("Registration verification failed");
    }
    const registrationInfo = result.registrationInfo;

    await this.db.insert(webauthnCredentials).values({
      userId,
      credentialId: response.id,
      publicKey: bytesToBase64Url(registrationInfo.credential.publicKey),
      signCount: registrationInfo.credential.counter ?? 0,
    });
  }

  // --- Authentication (passkey login; email + allowList for M1) -------------

  /** Passkey login, step 1: options for the given email (no enumeration). */
  async createAuthenticationChallenge(
    email: string,
  ): Promise<{ challengeId: string; options: unknown }> {
    const normalized = email.trim().toLowerCase();
    const [user] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);

    let allowCredentials: { id: string }[] = [];
    if (user !== undefined) {
      const creds = await this.db
        .select({ credentialId: webauthnCredentials.credentialId })
        .from(webauthnCredentials)
        .where(eq(webauthnCredentials.userId, user.id));
      allowCredentials = creds.map((c) => ({ id: c.credentialId }));
    }
    // Unknown email ⇒ empty allow-list: the flow fails generically at verify
    // time, so the options endpoint never reveals whether an account exists.

    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials,
      userVerification: "preferred",
    });

    const challengeId = this.storeChallenge(options.challenge, normalized);
    return { challengeId, options };
  }

  async completeAuthentication(
    email: string,
    challengeId: string,
    response: AuthenticationResponseJSON,
  ): Promise<User> {
    const normalized = email.trim().toLowerCase();
    const challenge = this.takeChallenge(challengeId, normalized);

    const [credential] = await this.db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.credentialId, response.id))
      .limit(1);
    if (credential === undefined) throw new PasskeyError("Unknown credential");

    let result: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
      result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: this.expectedOrigin,
        expectedRPID: this.rpID,
        // Login options advertise userVerification: "preferred" (magic-link
        // parity: passkeys speed up sign-in, they don't harden it), so a
        // non-UV authenticator must still verify — the library's default
        // (true) would contradict the options we sent.
        requireUserVerification: false,
        credential: {
          id: credential.credentialId,
          publicKey: base64UrlToBytes(credential.publicKey),
          counter: credential.signCount,
        },
      });
    } catch {
      throw new PasskeyError("Authentication verification failed");
    }
    if (!result.verified) throw new PasskeyError("Authentication verification failed");
    const newCounter = result.authenticationInfo.newCounter;

    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, credential.userId))
      .limit(1);
    if (user === undefined || user.deletedAt !== null) throw new PasskeyError("Unknown user");

    await this.db
      .update(webauthnCredentials)
      .set({ signCount: newCounter, lastUsedAt: new Date() })
      .where(eq(webauthnCredentials.id, credential.id));

    return user;
  }

  async listForUser(userId: string) {
    return this.db
      .select({
        id: webauthnCredentials.id,
        createdAt: webauthnCredentials.createdAt,
        lastUsedAt: webauthnCredentials.lastUsedAt,
      })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, userId));
  }

  /**
   * Remove one of the user's own credentials. The ownership predicate is part
   * of the query itself, so another member's credential id deletes nothing.
   * Malformed ids are rejected here rather than blowing up the uuid
   * comparison (a 404, not a 500). Returns true when a row was removed.
   */
  async deleteCredential(userId: string, credentialId: string): Promise<boolean> {
    if (!UUID_RE.test(credentialId)) return false;
    const deleted = await this.db
      .delete(webauthnCredentials)
      .where(and(eq(webauthnCredentials.id, credentialId), eq(webauthnCredentials.userId, userId)))
      .returning({ id: webauthnCredentials.id });
    return deleted.length > 0;
  }

  // --- Challenge store (in-process, TTL'd) -----------------------------------

  private storeChallenge(challenge: string, subject: string): string {
    const id = randomBytes(16).toString("base64url");
    this.challenges.set(id, {
      value: challenge,
      subject,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });
    return id;
  }

  private takeChallenge(challengeId: string, subject: string): string {
    const stored = this.challenges.get(challengeId);
    this.challenges.delete(challengeId);
    if (stored === undefined || stored.subject !== subject || stored.expiresAt < Date.now()) {
      throw new BadRequestException({
        code: "passkey_challenge_invalid",
        message: "Passkey challenge missing or expired — restart the flow",
      });
    }
    return stored.value;
  }

  private async findUser(userId: string): Promise<User> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (user === undefined) throw new PasskeyError("Unknown user");
    return user;
  }
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(value, "base64url");
  const out = new Uint8Array(buf.length);
  out.set(buf);
  return out;
}
