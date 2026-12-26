import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { healthResponseSchema, type HealthResponse } from "@bowerbird/contracts";

import { HealthService } from "./health.service.js";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOkResponse({
    description: "Service is up. The payload is validated against the shared contract.",
    schema: {
      type: "object",
      properties: { status: { type: "string", enum: ["ok"] } },
      required: ["status"],
    },
  })
  getHealth(): HealthResponse {
    // Dogfood the shared contract at runtime: the response must parse.
    return healthResponseSchema.parse(this.healthService.getHealth());
  }
}
