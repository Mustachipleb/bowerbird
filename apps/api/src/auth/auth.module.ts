import { Module } from "@nestjs/common";

import { AuthController } from "./auth.controller.js";
import { MagicLinksService } from "./magic-links.service.js";
import { MailService } from "./mail.service.js";
import { PasskeysController } from "./passkeys.controller.js";
import { PasskeysService } from "./passkeys.service.js";
import { SessionsService } from "./sessions.service.js";
import { UsersModule } from "../users/users.module.js";

/**
 * Identity: magic-link sessions (Postgres-backed, hashed tokens) + optional
 * WebAuthn passkeys. Exports the magic-link/mail services so the invites
 * module can issue account-creation links (spec §3.1 flow).
 */
@Module({
  imports: [UsersModule],
  controllers: [AuthController, PasskeysController],
  providers: [SessionsService, MagicLinksService, MailService, PasskeysService],
  exports: [MagicLinksService, MailService, SessionsService],
})
export class AuthModule {}
