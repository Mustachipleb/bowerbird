import { Body, Controller, Get, Put, UseGuards } from "@nestjs/common";
import {
  profileSchema,
  profileUpdateSchema,
  type Profile,
  type ProfileUpdate,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { ProfilesService } from "./profiles.service.js";

/**
 * The member's own bower (M2). Session-guarded and self-scoped — M2 has no
 * cross-member profile exposure; that arrives with M3/M4 matching.
 */
@Controller("me/profile")
@UseGuards(SessionGuard)
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  /** The profile — empty is valid (spec §4.1: built up over weeks). */
  @Get()
  async get(@CurrentUser() user: User): Promise<Profile> {
    return profileSchema.parse(await this.profiles.getOrCreate(user.id));
  }

  /** Section-wise update: only present fields are written, `null` clears. */
  @Put()
  async update(
    @CurrentUser() user: User,
    @Body(new ZodPipe(profileUpdateSchema)) body: ProfileUpdate,
  ): Promise<Profile> {
    return profileSchema.parse(await this.profiles.update(user.id, body));
  }
}
