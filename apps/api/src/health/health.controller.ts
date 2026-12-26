import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { healthResponseSchema, isHealthy, type HealthResponse } from "@bowerbird/contracts";

import { HealthService } from "./health.service.js";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * 200 when the process and its database are healthy; 503 (same contract
   * shape, `status: "degraded"`) when the database is unreachable — so
   * compose healthchecks and Caddy's `depends_on: service_healthy` hold back
   * traffic instead of serving a broken instance.
   */
  @Get()
  @ApiOkResponse({
    description: "Service and database are up.",
    schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["ok"] },
        database: { type: "string", enum: ["ok"] },
      },
      required: ["status", "database"],
    },
  })
  async getHealth(): Promise<HealthResponse> {
    // Dogfood the shared contract at runtime: the response must parse.
    const health = healthResponseSchema.parse(await this.healthService.getHealth());
    if (!isHealthy(health)) {
      throw new ServiceUnavailableException(health);
    }
    return health;
  }
}
