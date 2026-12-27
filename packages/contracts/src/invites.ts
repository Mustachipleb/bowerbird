import { z } from "zod";

import { ageAttestationSchema } from "./attestation.js";
import { localeSchema } from "./locales.js";

/**
 * Invite codes are single-use, valid 30 days, bound to their inviter and
 * recorded for trust & safety only — never displayed publicly (spec §3.1).
 *
 * Wire format: Crockford-ish base32 (no I/L/O/U to avoid transcription
 * errors), shown to humans grouped in fours; stored/validated normalized.
 */
export const INVITE_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const INVITE_CODE_LENGTH = 16;

/** Normalize user input: strip separators/lowercase before matching. */
export function normalizeInviteCode(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

export const inviteCodeSchema = z
  .string()
  .transform(normalizeInviteCode)
  .refine((code) => code.length === INVITE_CODE_LENGTH && /^[0-9A-Z]+$/.test(code), {
    message: "Invite code must be 16 letters/digits",
    params: { rule: "inviteCodeFormat" },
  });

export type InviteCode = z.infer<typeof inviteCodeSchema>;

/**
 * Redeem step 1: validate the code and send a magic link. The account is
 * created only when the magic link is consumed (the code is bound to the
 * inviter and marked redeemed at that point, atomically).
 *
 * `ageConfirmed` is the 18+ attestation (spec §3: 18+ only, Bowerbird's own
 * commitment) — an explicit, required checkbox whose actual state is sent
 * (only `true` validates; see `ageAttestationSchema`). Full age-assurance
 * design is a Phase 0 decision.
 */
export const inviteRedeemRequestSchema = z.object({
  code: inviteCodeSchema,
  email: z.email(),
  locale: localeSchema,
  ageConfirmed: ageAttestationSchema,
});

export type InviteRedeemRequest = z.infer<typeof inviteRedeemRequestSchema>;

/**
 * Member-created invite (from their banked budget). The response carries the
 * code and its expiry — no countdown UI, no nagging (spec §3.1: "no nagging
 * reminders, no countdowns"); the web app shows the expiry date plainly.
 */
export const inviteCreateResponseSchema = z.object({
  code: z.string(),
  expiresAt: z.iso.datetime(),
});

export type InviteCreateResponse = z.infer<typeof inviteCreateResponseSchema>;

/**
 * A member's invite budget (spec §3.1): 2 invites/month, banked to a cap of
 * 5, replenished by time and standing only — never by activity. `paused`
 * reflects a trust & safety pause (e.g. an invitee banned for serious abuse).
 *
 * These are the member's own numbers, shown only to them — never public
 * metrics (spec §2.2).
 */
export const inviteBalanceSchema = z.object({
  available: z.number().int().min(0),
  cap: z.number().int().min(0),
  perMonth: z.number().int().min(0),
  issued: z.number().int().min(0),
  paused: z.boolean(),
});

export type InviteBalance = z.infer<typeof inviteBalanceSchema>;
