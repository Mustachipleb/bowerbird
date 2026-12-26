import { z } from "zod";

/**
 * Zod schema for the API's environment. Startup fails fast with a readable
 * report when something is missing or malformed — no half-configured service.
 *
 * M1 additions: database, sessions/magic links, email delivery, WebAuthn
 * relying-party settings, and the invite budget parameters from spec §3.1.
 */

/** Matches `deploy/compose.dev.yml` defaults — local dev works out of the box. */
export const DEV_DATABASE_URL_DEFAULT = "postgresql://bowerbird:bowerbird@localhost:5432/bowerbird";

/**
 * Optional strings treat "" as unset. Docker Compose passes empty variables
 * through as empty strings, which would otherwise turn "not configured" into
 * "configured with nothing" (empty SMTP auth, empty WebAuthn rp id).
 */
const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),

    // --- Database (M1) -------------------------------------------------------
    // Required in production (no default); falls back to the dev-compose
    // default otherwise (normalized in loadEnv below).
    DATABASE_URL: z.string().min(1).optional(),

    // --- Sessions & magic links (M1) ------------------------------------------
    /** Public origin of the app (Caddy in prod, Vite dev server in dev). */
    WEB_APP_URL: z.url().default("http://localhost:5173"),
    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
    MAGIC_LINK_TTL_MINUTES: z.coerce.number().int().positive().default(15),

    // --- Email (M1) -----------------------------------------------------------
    /** "smtp" for real delivery (Mailpit in dev); "memory" captures in-process
     *  for tests — refused at startup in production. */
    MAIL_MODE: z.enum(["smtp", "memory"]).default("smtp"),
    SMTP_HOST: z.string().default("localhost"),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: optionalText,
    SMTP_PASSWORD: optionalText,
    SMTP_FROM: z.string().default("Bowerbird <no-reply@bowerbird.example>"),

    // --- WebAuthn relying party (M1) -------------------------------------------
    /** Defaults to the hostname of WEB_APP_URL; set explicitly per domain. */
    WEBAUTHN_RP_ID: optionalText,
    WEBAUTHN_RP_NAME: z.string().default("Bowerbird"),

    // --- Invite budget (spec §3.1: 2/month, banked to 5, 30-day codes) ---------
    INVITE_TTL_DAYS: z.coerce.number().int().positive().default(30),
    INVITES_PER_MONTH: z.coerce.number().int().positive().default(2),
    INVITE_CAP: z.coerce.number().int().positive().default(5),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.DATABASE_URL === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production (no default)",
      });
    }
    if (env.NODE_ENV === "production" && env.MAIL_MODE !== "smtp") {
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_MODE"],
        message: "MAIL_MODE=memory is only allowed outside production",
      });
    }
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
  const env = parsed.data;
  // Normalize: dev fallback for the database URL, trailing-slash-free origin.
  if (env.DATABASE_URL === undefined) {
    env.DATABASE_URL = DEV_DATABASE_URL_DEFAULT;
  }
  env.WEB_APP_URL = env.WEB_APP_URL.replace(/\/+$/, "");
  return env;
}
