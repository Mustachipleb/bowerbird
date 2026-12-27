import { Controller, Get } from "@nestjs/common";
import { transparencyMetricsSchema, type TransparencyMetrics } from "@bowerbird/contracts";

import { ModerationService } from "./moderation.service.js";

/**
 * The public transparency endpoint (DSA Art. 15 / spec §5): aggregate
 * moderation volume, outcomes, response times and the gender-balance
 * share for the calendar year. No session, no per-member data — the
 * contract shape cannot carry any (the wire has no field for one).
 */
@Controller("transparency")
export class TransparencyController {
  constructor(private readonly moderation: ModerationService) {}

  @Get()
  async metrics(): Promise<TransparencyMetrics> {
    return transparencyMetricsSchema.parse(await this.moderation.transparencyMetrics());
  }
}
