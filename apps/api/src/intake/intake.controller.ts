import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  intakeAcceptedSchema,
  intakeRequestSchema,
  type IntakeAccepted,
  type IntakeRequest,
} from "@bowerbird/contracts";

import { ZodPipe } from "../common/zod.pipe.js";
import { IntakeService } from "./intake.service.js";

/**
 * Public interest form for people without an invite (spec §3.1). Rate-
 * limited; the response is content-free by contract — no position, no queue,
 * no timeline (and the schema makes a position structurally impossible).
 */
@Controller("intake")
export class IntakeController {
  constructor(private readonly intake: IntakeService) {}

  @Post()
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  @HttpCode(202)
  async submit(
    @Body(new ZodPipe(intakeRequestSchema)) body: IntakeRequest,
  ): Promise<IntakeAccepted> {
    await this.intake.submit(body);
    return intakeAcceptedSchema.parse({ accepted: true });
  }
}
