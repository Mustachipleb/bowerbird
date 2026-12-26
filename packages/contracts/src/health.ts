import { z } from "zod";

/**
 * Response of `GET /api/health`.
 *
 * Liveness + a database readiness check (the API owns a database since M1).
 * When the database is unreachable the endpoint answers 503 with
 * `status: "degraded"` so orchestrators (compose healthchecks, Caddy's
 * `depends_on: service_healthy`) hold back traffic instead of serving a
 * broken instance.
 *
 * Keep this schema dependency-free: everything downstream (OpenAPI docs,
 * typed API client, tests) derives from it.
 */
export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.enum(["ok", "unavailable"]),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** True when the payload describes a fully healthy instance (HTTP 200 case). */
export function isHealthy(response: HealthResponse): boolean {
  return response.status === "ok" && response.database === "ok";
}
