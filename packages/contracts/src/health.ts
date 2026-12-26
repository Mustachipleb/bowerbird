import { z } from "zod";

/**
 * Response of `GET /api/health`.
 *
 * The first shared contract between the API and the web app. Keep this schema
 * dependency-free: everything downstream (OpenAPI docs, typed API client,
 * tests) derives from it.
 *
 * TODO(M1): extend health/readiness reporting (e.g. database connectivity)
 * once the API owns a database.
 */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
