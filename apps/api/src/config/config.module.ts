import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { loadEnv, type Env } from "./env.js";

/**
 * Global, Zod-validated configuration. Any invalid/missing variable fails
 * application startup with a readable report instead of a silent default.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config: Record<string, unknown>) => loadEnv(config as NodeJS.ProcessEnv),
      cache: true,
    }),
  ],
})
export class AppConfigModule {}

export type { Env };
