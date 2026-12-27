import { z } from "zod";

/**
 * The 18+ attestation (spec §3: Bowerbird is 18+ only — its own commitment,
 * not a legal age-assurance system; full design is a Phase 0 decision).
 *
 * Shared by invite redemption and intake. The wire type is `boolean` so a
 * client can send the actual checkbox state; only `true` validates. The
 * failure carries a stable `rule` param the web app maps to a localized
 * message (`errors.rules.ageAttestation`) — a client that bypasses its own
 * disabled-submit guard gets an honest, translated rejection instead of a
 * payload that claims an attestation the user never gave (audit P0-9).
 */
export const ageAttestationSchema = z.boolean().refine((value) => value, {
  message: "You must confirm you are 18 or older",
  params: { rule: "ageAttestation" },
});

export type AgeAttestation = z.infer<typeof ageAttestationSchema>;
