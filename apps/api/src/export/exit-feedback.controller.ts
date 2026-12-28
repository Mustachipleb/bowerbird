import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { exitFeedbackRequestSchema, type ExitFeedbackRequest } from "@bowerbird/contracts";

import { SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";

import { ExitFeedbackService } from "./exit-feedback.service.js";

/**
 * Exit feedback (product decision 2026-12-28): the optional "why are you
 * leaving?" step of account erasure.
 *
 * The path is deliberately NOT under `me/`: the answer is stored without
 * any member link (see {@link ExitFeedbackService}), so the route says what
 * it is. Session-guarded like every write (members only — anti-spam), but
 * the session is the gate, not the owner: nothing here is ever joined back
 * to a person.
 */
@Controller("exit-feedback")
@UseGuards(SessionGuard)
export class ExitFeedbackController {
  constructor(private readonly exitFeedback: ExitFeedbackService) {}

  /** Store the (anonymous) reasons; 204. An empty selection stores nothing. */
  @Post()
  @HttpCode(204)
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  async submit(
    @Body(new ZodPipe(exitFeedbackRequestSchema)) body: ExitFeedbackRequest,
  ): Promise<void> {
    await this.exitFeedback.submit(body);
  }
}