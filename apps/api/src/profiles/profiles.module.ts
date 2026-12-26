import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ProfilesController } from "./profiles.controller.js";
import { ProfilesService } from "./profiles.service.js";

/** Profile declarations (M2, spec §4.1/§4.2). */
@Module({
  imports: [AuthModule],
  controllers: [ProfilesController],
  providers: [ProfilesService],
  exports: [ProfilesService],
})
export class ProfilesModule {}
