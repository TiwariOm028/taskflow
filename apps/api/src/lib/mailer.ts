import { env } from '../config/env.js';
import { logger } from './logger.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Development adapter: logs the email and keeps the last 50 in memory so they can be read
 * at GET /api/v1/dev/mail (never mounted in production). Implement Mailer for a real
 * provider (Resend, SES, Postmark…) and select it via MAIL_DRIVER.
 */
class LogMailer implements Mailer {
  outbox: (MailMessage & { sentAt: string })[] = [];
  async send(message: MailMessage) {
    this.outbox.unshift({ ...message, sentAt: new Date().toISOString() });
    this.outbox.length = Math.min(this.outbox.length, 50);
    logger.info(
      { to: message.to, subject: message.subject },
      `[mail] ${message.subject}\n${message.text}`,
    );
  }
}

export const devMailer = new LogMailer();
export const mailer: Mailer = devMailer; // switch on env.MAIL_DRIVER once a provider adapter exists
export const appLink = (path: string) => new URL(path, env.APP_URL).toString();
