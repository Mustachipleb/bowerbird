import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from "@nestjs/common";
import {
  dailySetSchema,
  interestAcceptedSchema,
  interestRequestSchema,
  introductionHistorySchema,
  matchListSchema,
  restingRequestSchema,
  type DailySet,
  type InterestAccepted,
  type InterestRequest,
  type IntroductionHistory,
  type MatchList,
  type RestingRequest,
  type RestingState,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { brusselsDay } from "./brussels-day.js";
import { DailySetsService } from "./daily-sets.service.js";
import { InterestsService } from "./interests.service.js";
import { RestingService } from "./resting.service.js";

/**
 * Matching endpoints (M3, spec §4.2/§4.3) — session-guarded and strictly
 * self-scoped: every response is built from the authenticated member's own
 * rows. No endpoint exposes another member's email, dealbreakers, raw
 * questionnaire values or exposure data (privacy floor: the contracts'
 * `introductionCandidateSchema` is the only cross-member shape).
 *
 * `GET /me/introductions/today` generates the member's set on demand when
 * the scheduled job has not run yet — the fallback is idempotent per member
 * per Europe/Brussels day, so users are never stranded and a set that was
 * shown is never reshuffled (product decision 2026-12-26).
 */
@Controller("me")
@UseGuards(SessionGuard)
export class MatchingController {
  constructor(
    private readonly dailySets: DailySetsService,
    private readonly interests: InterestsService,
    private readonly resting: RestingService,
  ) {}

  /** Today's daily set: candidate views + why bullets + interest state. */
  @Get("introductions/today")
  async today(@CurrentUser() user: User): Promise<DailySet> {
    return dailySetSchema.parse(await this.dailySets.getTodaySet(user.id, brusselsDay()));
  }

  /**
   * Resting mode (IDEAS.MD idea 6, approved 2026-12-28): the member's own
   * pause on new introductions. The state is self-scoped; starting a rest
   * or resuming are always available, and nothing about the rest is shown
   * to other members (no badge, no counter, no "last seen" hint).
   */
  @Get("resting")
  async getResting(@CurrentUser() user: User): Promise<RestingState> {
    return this.resting.getState(user.id);
  }

  @Put("resting")
  async setResting(
    @CurrentUser() user: User,
    @Body(new ZodPipe(restingRequestSchema)) body: RestingRequest,
  ): Promise<RestingState> {
    return this.resting.setResting(user.id, body);
  }

  /** Resolved round history — neutral closures, never who declined. */
  @Get("introductions/history")
  async history(@CurrentUser() user: User): Promise<IntroductionHistory> {
    return introductionHistorySchema.parse(await this.interests.history(user.id));
  }

  /**
   * Express interest ("yes") in a candidate from today's set. The response
   * is the generic acceptance — identical whether or not the recipient has
   * seen the sender, carrying nothing about the recipient's state (no
   * leakage of pending interests). A reciprocal yes forms the match
   * silently.
   */
  @Post("interests")
  @HttpCode(201)
  async expressInterest(
    @CurrentUser() user: User,
    @Body(new ZodPipe(interestRequestSchema)) body: InterestRequest,
  ): Promise<InterestAccepted> {
    return interestAcceptedSchema.parse(
      await this.interests.expressInterest(user.id, body.toUserId, brusselsDay()),
    );
  }

  /** Formed matches (both said yes), newest first. */
  @Get("matches")
  async matches(@CurrentUser() user: User): Promise<MatchList> {
    return matchListSchema.parse(await this.interests.listMatches(user.id));
  }
}
