import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer, { type Transporter } from "nodemailer";

import type { Locale } from "@bowerbird/contracts";

import { redactError } from "../common/redact.js";
import type { Env } from "../config/env.js";
import {
  renderMagicLinkEmail,
  renderNotificationEmail,
  type MagicLinkKind,
  type NotificationKind,
} from "./email-templates.js";

export interface SentEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Outbound email. Two modes (MAIL_MODE):
 * - "smtp": real delivery via nodemailer (Mailpit in dev, Brevo/Mailjet in
 *   prod — provider decision at M2, architecture §9.4).
 * - "memory": captures messages in-process for tests; refused at startup in
 *   production (env schema enforces this).
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private captured: SentEmail[] = [];

  constructor(private readonly config: ConfigService<Env, true>) {}

  onModuleInit(): void {
    const mode = this.config.get("MAIL_MODE", { infer: true });
    if (mode === "smtp") {
      this.transporter = nodemailer.createTransport({
        host: this.config.get("SMTP_HOST", { infer: true }),
        port: this.config.get("SMTP_PORT", { infer: true }),
        secure: false, // Mailpit in dev; STARTTLS/upstream TLS in prod
        auth:
          this.config.get("SMTP_USER", { infer: true }) === undefined
            ? undefined
            : {
                user: this.config.get("SMTP_USER", { infer: true }),
                pass: this.config.get("SMTP_PASSWORD", { infer: true }),
              },
      });
    } else {
      this.logger.warn("MAIL_MODE=memory — emails are captured in-process, not delivered");
    }
  }

  /** Send a magic-link email, localized to `locale`. */
  async sendMagicLink(opts: {
    to: string;
    locale: Locale;
    url: string;
    kind: MagicLinkKind;
  }): Promise<void> {
    // The email states the configured TTL, not a hardcoded one (audit F6).
    const rendered = renderMagicLinkEmail(
      opts.kind,
      opts.locale,
      opts.url,
      this.config.get("MAGIC_LINK_TTL_MINUTES", { infer: true }),
    );
    await this.deliver({ to: opts.to, ...rendered }, `magic link (${opts.kind})`);
  }

  /**
   * Send a conversation notification (M4) — "new match" or "new message",
   * localized to `locale`. Opt-in only: the caller checks the recipient's
   * preference first (default off). The email never quotes a message body
   * or a name — it links to the app (privacy floor).
   */
  async sendNotification(opts: {
    to: string;
    locale: Locale;
    url: string;
    kind: NotificationKind;
  }): Promise<void> {
    const rendered = renderNotificationEmail(opts.kind, opts.locale, opts.url);
    await this.deliver({ to: opts.to, ...rendered }, `notification (${opts.kind})`);
  }

  /**
   * Shared delivery: capture in memory mode, send via SMTP otherwise.
   * Delivery failures are redacted (they can quote the recipient) and
   * rethrown — callers decide whether a failure is fatal (magic links:
   * yes) or logged and swallowed (notifications: yes, never block a match
   * or a send on email).
   */
  private async deliver(message: SentEmail, label: string): Promise<void> {
    if (this.transporter === null) {
      this.captured.push(message);
      // Audit F8: recipient addresses are personal data — never logged.
      this.logger.log(`[memory] ${label} captured`);
      return;
    }
    try {
      await this.transporter.sendMail({
        from: this.config.get("SMTP_FROM", { infer: true }),
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (err) {
      this.logger.error(redactError(err));
      throw err;
    }
    this.logger.log(`${label} sent`);
  }

  /** Test-only: messages captured in memory mode. */
  getCaptured(): readonly SentEmail[] {
    return this.captured;
  }

  /** Test-only: extract the magic-link URL from the newest captured email. */
  latestMagicLinkUrl(): string | null {
    const newest = this.captured[this.captured.length - 1];
    if (newest === undefined) return null;
    const match = /\bhttps?:\/\/\S+/.exec(newest.text);
    return match?.[0] ?? null;
  }
}
