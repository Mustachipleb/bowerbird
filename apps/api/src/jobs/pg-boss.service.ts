import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PgBoss } from "pg-boss";

import type { Env } from "../config/env.js";

/**
 * pg-boss lifecycle (product decision 2026-12-26: durable jobs via pg-boss —
 * Postgres-only, no Redis; `@nestjs/schedule` remains for housekeeping
 * crons). One boss instance per process, started lazily on first use and
 * stopped on application shutdown.
 *
 * `JOBS_ENABLED=false` disables the runner entirely (integration tests set
 * it: they drive generation directly and must not race a background
 * scheduler). Everything else — schedule registration, work handlers — is
 * owned by the domain modules (see MatchingJobsService).
 */
@Injectable()
export class PgBossService implements OnModuleDestroy {
  private readonly logger = new Logger(PgBossService.name);
  private boss: PgBoss | null = null;
  private starting: Promise<PgBoss> | null = null;

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Whether the job runner is enabled (JOBS_ENABLED, default true). */
  get enabled(): boolean {
    return this.config.get("JOBS_ENABLED", { infer: true });
  }

  /**
   * The started boss (starts it on first use), or null when disabled.
   * Concurrent callers share one start.
   */
  async ready(): Promise<PgBoss | null> {
    if (!this.enabled) return null;
    if (this.boss !== null) return this.boss;
    this.starting ??= this.start().catch((err: unknown) => {
      // A failed start must not wedge later callers on a rejected promise.
      this.starting = null;
      throw err;
    });
    return this.starting;
  }

  private async start(): Promise<PgBoss> {
    const boss = new PgBoss({
      connectionString: this.config.get("DATABASE_URL", { infer: true }),
    });
    boss.on("error", (err: Error) => {
      // Never crash the process on a queue hiccup — log and keep serving.
      this.logger.error(`pg-boss error: ${err.message}`);
    });
    await boss.start();
    this.boss = boss;
    this.starting = null;
    this.logger.log("pg-boss started");
    return boss;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.boss === null) return;
    const boss = this.boss;
    this.boss = null;
    await boss.stop();
    this.logger.log("pg-boss stopped");
  }
}
