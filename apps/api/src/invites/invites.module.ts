import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { InvitesController } from "./invites.controller.js";
import { InvitesService } from "./invites.service.js";

/** Invite codes, budgets and redemption (spec §3.1). */
@Module({
  imports: [AuthModule],
  controllers: [InvitesController],
  providers: [InvitesService],
  exports: [InvitesService],
})
export class InvitesModule {}
