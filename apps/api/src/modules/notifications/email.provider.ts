import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import {
  EmailSendError,
  type EmailMessage,
  type EmailProvider,
} from './notifier.interface';

const RESEND_URL = 'https://api.resend.com/emails';
const REQUEST_TIMEOUT_MS = 10_000;
const PERMANENT_STATUSES = new Set([400, 404, 422]);

@Injectable()
export class ResendEmailProvider implements EmailProvider {
  constructor(private readonly config: AppConfigService) {}

  async send(message: EmailMessage): Promise<{ id: string }> {
    let res: Response;
    try {
      res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.getOrThrow('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': message.idempotencyKey,
        },
        body: JSON.stringify({
          from: this.config.getOrThrow('EMAIL_FROM'),
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new EmailSendError(
        `Resend unreachable: ${(err as Error).message}`,
        true,
      );
    }

    const body = (await res.json().catch(() => null)) as {
      id?: string;
      message?: string;
    } | null;
    if (res.ok && body?.id) return { id: body.id };

    const reason = body?.message ?? `HTTP ${res.status}`;
    throw new EmailSendError(
      `Resend rejected the email (${res.status}): ${reason}`,
      !PERMANENT_STATUSES.has(res.status),
    );
  }
}
