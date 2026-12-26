import { Global, Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import type { Env } from "../config/env.js";
import * as schema from "./schema.js";

/** Injection tokens for the database layer. */
export const DB = Symbol("DB");
export const PG_POOL = Symbol("PG_POOL");

export type Database = NodePgDatabase<typeof schema>;

/**
 * Postgres connection pool + Drizzle instance, global so every domain module
 * can inject {@link DB}. The pool is created once from the Zod-validated env
 * and closed on application shutdown.
 */
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Pool => {
        const pool = new Pool({ connectionString: config.get("DATABASE_URL", { infer: true }) });
        // A failed connection must not crash the pool silently.
        pool.on("error", (err) => {
          // pino arrives with M2 logging conventions; stderr is fine for now.
          console.error("[db] idle client error:", err.message);
        });
        return pool;
      },
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool): Database => drizzle(pool, { schema }),
    },
  ],
  exports: [DB, PG_POOL],
})
export class DbModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /** Graceful shutdown: end the pool so idle clients don't hold the loop. */
  onModuleDestroy(): void {
    void this.pool.end();
  }
}
