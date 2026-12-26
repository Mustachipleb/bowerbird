import { Injectable, Inject } from "@nestjs/common";

import { healthResponseSchema, type HealthResponse } from "@bowerbird/contracts";
import { sql } from "drizzle-orm";

import { DB, type Database } from "../db/db.module.js";

@Injectable()
export class HealthService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Liveness + database readiness (M1). The controller turns a degraded
   * result into HTTP 503 so orchestrators hold back traffic.
   */
  async getHealth(): Promise<HealthResponse> {
    try {
      await this.db.execute(sql`select 1`);
      return healthResponseSchema.parse({ status: "ok", database: "ok" });
    } catch {
      return healthResponseSchema.parse({ status: "degraded", database: "unavailable" });
    }
  }
}
