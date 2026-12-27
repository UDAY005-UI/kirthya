import { Logger } from '@nestjs/common';
import type { EmailMessage, EmailProvider } from './notifier.interface';

export class FakeNotifier implements EmailProvider {
  readonly sent: EmailMessage[] = [];
  readonly failures: Error[] = [];
  private readonly logger = new Logger('FakeNotifier');
  private seq = 0;

  constructor(private readonly verbose = false) {}

  async send(message: EmailMessage): Promise<{ id: string }> {
    const failure = this.failures.shift();
    if (failure) return Promise.reject(failure);

    this.sent.push(message);
    if (this.verbose)
      this.logger.log(
        `Email to ${message.to}: ${message.subject}\n${message.text}`,
      );
    return Promise.resolve({ id: `fake_email_${++this.seq}` });
  }
}
