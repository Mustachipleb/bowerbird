import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit configuration (migrations only — the runtime uses the Drizzle
 * client wired in src/db/db.module.ts).
 *
 * Generate:  pnpm --filter @bowerbird/api db:generate
 * Apply:     pnpm --filter @bowerbird/api db:migrate   (needs a build first)
 *
 * The URL defaults to the dev-compose Postgres; CI/deploy set DATABASE_URL.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./migrations",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://bowerbird:bowerbird@localhost:5432/bowerbird",
  },
});
