import { Inject, Injectable } from "@nestjs/common";
import type { ExitFeedbackRequest } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { exitFeedback } from "../db/schema.js";

/**
 * Exit feedback (product decision 2026-12-28): the optional "why are you
 * leaving?" step of account erasure.
 *
 * The answer is stored ANONYMOUSLY — one row per selected reason per
 * departure (reason + day), no user id, no session reference, no free
 * text. It informs the product without becoming data about a person
 * (spec §2.2 declared-only posture): never exported, never joined to a
 * member. An empty selection means the member skipped the question, and
 * skipping stores nothing — feedback never blocks or delays erasure.
 */
@Injectable()
export class ExitFeedbackService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async submit(request: ExitFeedbackRequest): Promise<void> {
    if (request.reasons.length === 0) return;
    const day = new Date().toISOString().slice(0, 10);
    await this.db.insert(exitFeedback).values(request.reasons.map((reason) => ({ reason, day })));
  }
}