import { Module } from "@nestjs/common";

import { IntakeController } from "./intake.controller.js";
import { IntakeService } from "./intake.service.js";

/** Curated intake interest form (spec §3.1). */
@Module({
  controllers: [IntakeController],
  providers: [IntakeService],
})
export class IntakeModule {}
