import { z } from "zod";

/**
 * Zod schema for the API's environment. Startup fails fast with a readable
 * report when something is missing or malformed — no half-configured service.
 *
 * TODO(M1): DATABASE_URL, SMTP_*, session signing material, CORS origins.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
});

export type Env = z.output<typeof envSchema>;

/** Parse + validate an env source (defaults to process.env). Throws on invalid input. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const report = Object.entries(parsed.error.flatten().fieldErrors)
      .map(([field, errors]) => `  ${field}: ${errors?.join(", ") ?? "invalid"}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${report}`);
  }
  return parsed.data;
}
