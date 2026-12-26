import { Injectable } from "@nestjs/common";

import type { HealthResponse } from "@bowerbird/contracts";

@Injectable()
export class HealthService {
  /**
   * Liveness for M0: the process is up and can serve requests.
   *
   * TODO(M1): extend with readiness checks (database connectivity) once the
   * API owns a database.
   */
  getHealth(): HealthResponse {
    return { status: "ok" };
  }
}
