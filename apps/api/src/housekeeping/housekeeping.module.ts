import { Module } from "@nestjs/common";

import { HousekeepingService } from "./housekeeping.service.js";

/** Scheduled cleanup (auth material expiry). */
@Module({
  providers: [HousekeepingService],
})
export class HousekeepingModule {}
