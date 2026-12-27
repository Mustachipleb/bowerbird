import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";

import { PushController, PushPublicKeyController } from "./push.controller.js";
import { PushService } from "./push.service.js";
import { PUSH_TRANSPORT, defaultPushTransport } from "./push-transport.js";

/**
 * Web push (M6, TODO P4-2): subscription storage + neutral-payload
 * delivery for the two opt-in events that exist (new match / new
 * message). A near-leaf module — db + config + AuthModule (the
 * SessionGuard the subscription endpoints run behind; same pattern as
 * TrustModule/ConversationsModule) — so conversations (and any future
 * event source) can import it without a cycle. VAPID is fail-safe: unset
 * keys mean push is simply off. The transport seam (PUSH_TRANSPORT) keeps
 * web-push behind an interface — the test suites replace it, production
 * uses the real one.
 */
@Module({
  imports: [AuthModule],
  controllers: [PushController, PushPublicKeyController],
  providers: [PushService, { provide: PUSH_TRANSPORT, useValue: defaultPushTransport }],
  exports: [PushService],
})
export class PushModule {}
