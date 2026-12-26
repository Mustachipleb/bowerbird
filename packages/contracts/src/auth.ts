import { z } from "zod";

import { localeSchema } from "./locales.js";

/**
 * Request a login magic link for an existing account.
 *
 * NOTE: magic links are never used to *create* accounts — account creation
 * goes through invite redemption (spec §3.1: invite-only beta). The response
 * to a login request is deliberately identical whether or not the address
 * exists (no account enumeration).
 */
export const magicLinkRequestSchema = z.object({
  email: z.email(),
  locale: localeSchema.optional(),
});

export type MagicLinkRequest = z.infer<typeof magicLinkRequestSchema>;

/** Roles for the M1 baseline; moderation roles arrive with M5. */
export const userRoleSchema = z.enum(["member", "admin"]);

export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * The authenticated user as the web app sees it. Deliberately small — no
 * profile data here (that is M2's "bower"); no metrics of any kind (spec §2.2).
 */
export const sessionUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  locale: localeSchema,
  role: userRoleSchema,
  /** Number of registered passkeys (0 = magic-link only). Optional add-on. */
  passkeyCount: z.number().int().min(0),
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

/** `GET /api/auth/session` returns this when a valid session cookie is present. */
export const sessionResponseSchema = sessionUserSchema;

export type SessionResponse = z.infer<typeof sessionResponseSchema>;

/** One registered passkey, as listed on the account page. */
export const passkeySchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});

export type Passkey = z.infer<typeof passkeySchema>;

export const passkeyListSchema = z.object({
  passkeys: z.array(passkeySchema),
});

export type PasskeyList = z.infer<typeof passkeyListSchema>;
