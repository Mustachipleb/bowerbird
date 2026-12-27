import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  conversationListQuerySchema,
  conversationListSchema,
  conversationSchema,
  messageListSchema,
  messageSchema,
  notificationPreferencesSchema,
  sendMessageRequestSchema,
  updateNotificationPreferencesRequestSchema,
  type Conversation,
  type ConversationList,
  type ConversationStatusFilter,
  type Message,
  type MessageList,
  type NotificationPreferences,
  type SendMessageRequest,
  type UpdateNotificationPreferencesRequest,
} from "@bowerbird/contracts";

import { CurrentUser, SessionGuard } from "../common/session.guard.js";
import { ZodPipe } from "../common/zod.pipe.js";
import type { User } from "../db/schema.js";

import { ConversationsService } from "./conversations.service.js";

/**
 * Conversation endpoints (M4, spec §4.5) — session-guarded and strictly
 * self-scoped: every response is built from the authenticated member's own
 * conversations, and ownership failures share one 404 envelope (no
 * enumeration). No typing/read/online endpoints exist — the product has
 * none (spec §4.5), and the contracts cannot carry them.
 *
 * The graceful close is one tap with no body: the response is the plain
 * conversation view, identical for both members — there is no "who
 * closed" anywhere.
 */
@Controller("me")
@UseGuards(SessionGuard)
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  /** The member's conversations (newest activity first; `?status=` filters). */
  @Get("conversations")
  async list(
    @CurrentUser() user: User,
    @Query(new ZodPipe(conversationListQuerySchema)) query: { status?: ConversationStatusFilter },
  ): Promise<ConversationList> {
    return conversationListSchema.parse(await this.conversations.list(user.id, query.status));
  }

  /** One conversation (with the counterpart privacy-floor view). */
  @Get("conversations/:id")
  async get(@CurrentUser() user: User, @Param("id") id: string): Promise<Conversation> {
    return conversationSchema.parse(await this.conversations.get(user.id, id));
  }

  /** The full thread, oldest first. */
  @Get("conversations/:id/messages")
  async messages(@CurrentUser() user: User, @Param("id") id: string): Promise<MessageList> {
    return messageListSchema.parse(await this.conversations.messages(user.id, id));
  }

  /**
   * Post a message (trimmed, 1–2000 chars). Closed and archived
   * conversations reject with a neutral 409. The recipient is notified
   * only if they opted in (default off).
   */
  @Post("conversations/:id/messages")
  @HttpCode(201)
  async send(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body(new ZodPipe(sendMessageRequestSchema)) body: SendMessageRequest,
  ): Promise<Message> {
    return messageSchema.parse(await this.conversations.send(user.id, id, body.body));
  }

  /** Graceful close — one tap, no body, neutral for both sides. */
  @Post("conversations/:id/close")
  @HttpCode(200)
  async close(@CurrentUser() user: User, @Param("id") id: string): Promise<Conversation> {
    return conversationSchema.parse(await this.conversations.close(user.id, id));
  }

  /** Restore an archived conversation. */
  @Post("conversations/:id/restore")
  @HttpCode(200)
  async restore(@CurrentUser() user: User, @Param("id") id: string): Promise<Conversation> {
    return conversationSchema.parse(await this.conversations.restore(user.id, id));
  }

  /** Notification preferences — both default off (opt-in only). */
  @Get("notification-preferences")
  async getPreferences(@CurrentUser() user: User): Promise<NotificationPreferences> {
    return notificationPreferencesSchema.parse(await this.conversations.getPreferences(user.id));
  }

  /** Partial update — omitted fields keep their value. */
  @Put("notification-preferences")
  async updatePreferences(
    @CurrentUser() user: User,
    @Body(new ZodPipe(updateNotificationPreferencesRequestSchema))
    patch: UpdateNotificationPreferencesRequest,
  ): Promise<NotificationPreferences> {
    return notificationPreferencesSchema.parse(
      await this.conversations.updatePreferences(user.id, patch),
    );
  }
}
