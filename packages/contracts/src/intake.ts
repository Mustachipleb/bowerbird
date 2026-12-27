import { z } from "zod";

import { ageAttestationSchema } from "./attestation.js";
import { localeSchema } from "./locales.js";

/**
 * Curated-intake interest form (spec §3.1): people without an invite can
 * express interest; cohorts are selected against published criteria,
 * prioritising under-represented groups.
 *
 * Hard rules encoded here:
 * - There is NO waitlist position / queue number anywhere in the schema —
 *   the API cannot return one, and copy must never imply one.
 * - `gender` exists solely for cohort balance (a decided, purpose-limited
 *   use — spec §3.1); it is special-category data (GDPR Art. 9) and the UI
 *   states the purpose next to the field.
 */
export const intakeGenderSchema = z.enum(["woman", "man", "nonbinary", "undisclosed"]);

export type IntakeGender = z.infer<typeof intakeGenderSchema>;

export const intakeRequestSchema = z.object({
  email: z.email(),
  locale: localeSchema,
  /** Self-declared, coarse — never precise geolocation (spec §3). */
  city: z.string().trim().min(2).max(80),
  gender: intakeGenderSchema,
  /** The actual 18+ checkbox state — only `true` validates (spec §3). */
  ageConfirmed: ageAttestationSchema,
});

export type IntakeRequest = z.infer<typeof intakeRequestSchema>;

/**
 * The only intake response: the submission was accepted for review. No
 * position, no queue, no timeline promises — review outcomes come by email.
 */
export const intakeAcceptedSchema = z.object({
  accepted: z.literal(true),
});

export type IntakeAccepted = z.infer<typeof intakeAcceptedSchema>;
