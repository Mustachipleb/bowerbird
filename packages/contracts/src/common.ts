import { z } from "zod";

/**
 * Generic 202 response for fire-and-forget operations (magic-link requests,
 * invite redemption, intake submissions). Deliberately content-free: the
 * client learns nothing beyond "accepted" — no account enumeration, no queue
 * positions, no timing hints (spec §3.1, §2.2).
 */
export const acceptedResponseSchema = z.object({
  accepted: z.literal(true),
});

export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>;
