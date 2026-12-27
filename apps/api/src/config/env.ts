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

    // --- Photo storage (M2) ------------------------------------------------------
    /** "local" = a directory on a mounted volume (M2 default, product decision
     *  2026-12-26); "s3" = S3-compatible object storage (Hetzner). Switching
     *  drivers is an env change only — see docs/architecture.md §9.2. */
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    /** Root directory for the local driver (Docker volume in the stack). */
    STORAGE_LOCAL_DIR: z.string().min(1).default("/data/photos"),
    // S3 driver settings — required when STORAGE_DRIVER=s3 (checked below).
    S3_BUCKET: optionalText,
    S3_REGION: optionalText,
    /** S3-compatible endpoint (e.g. Hetzner Object Storage); unset = AWS. */
    S3_ENDPOINT: optionalText,
    S3_ACCESS_KEY_ID: optionalText,
    S3_SECRET_ACCESS_KEY: optionalText,

    // --- Matching (M3, spec §4.2/§4.3) ------------------------------------------
    /** Daily set size target. Product clamp 3..5 (contracts
     *  DAILY_SET_SIZE_MIN/MAX); fewer eligible candidates → show all, never
     *  padded. Validated here so a misconfiguration fails fast at startup. */
    DAILY_SET_SIZE: z.coerce.number().int().min(3).max(5).default(5),
    /** Pending-interest lifetime in days (product decision 2026-12-26: 7,
     *  configurable). The contracts' INTEREST_TTL_DAYS is the default. */
    INTEREST_TTL_DAYS: z.coerce.number().int().positive().default(7),
    /** pg-boss job runner (daily set scheduling, round closures). Integration
     *  tests set false — they drive generation directly and must not race a
     *  background scheduler. */
    JOBS_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),

    // --- Web push (M6, TODO P4-2) ------------------------------------------------
    /** VAPID keys for Web Push. ALL THREE must be set or push is simply
     *  off (fail-safe — no external service, nothing else degrades). The
     *  operator generates a pair with `npx web-push generate-vapid-keys`
     *  (README documents this); the private key is a secret. */
    VAPID_SUBJECT: optionalText,
    VAPID_PUBLIC_KEY: optionalText,
    VAPID_PRIVATE_KEY: optionalText,

    // --- Logging (audit F8) ------------------------------------------------------
    /** Pino level override; per-NODE_ENV defaults apply when unset (test:
     *  silent, production: info, development: debug). */
    LOG_LEVEL: optionalText,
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
    if (env.STORAGE_DRIVER === "s3") {
      for (const [field, value] of [
        ["S3_BUCKET", env.S3_BUCKET],
        ["S3_ACCESS_KEY_ID", env.S3_ACCESS_KEY_ID],
        ["S3_SECRET_ACCESS_KEY", env.S3_SECRET_ACCESS_KEY],
      ] as const) {
        if (value === undefined) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: `${field} is required when STORAGE_DRIVER=s3`,
          });
        }
      }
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
