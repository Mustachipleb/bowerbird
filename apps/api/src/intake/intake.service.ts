import { Inject, Injectable } from "@nestjs/common";

import type { IntakeRequest } from "@bowerbird/contracts";

import { DB, type Database } from "../db/db.module.js";
import { intakeRequests } from "../db/schema.js";

/**
 * Curated intake (spec §3.1): submissions are stored for review against
 * published criteria. There is no waitlist position, no queue number, and no
 * automatic decision — the only response the API gives is "accepted".
 */
@Injectable()
export class IntakeService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async submit(request: IntakeRequest): Promise<void> {
    await this.db.insert(intakeRequests).values({
      email: request.email.trim().toLowerCase(),
      locale: request.locale,
      city: request.city,
      gender: request.gender,
    });
  }
}
