import { Injectable } from '@nestjs/common';
import type { OutboxHandler } from './outbox.types';

@Injectable()
export class OutboxHandlerRegistry {
  private readonly handlers = new Map<string, OutboxHandler[]>();

  register(type: string, handler: OutboxHandler): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  handlersFor(type: string): OutboxHandler[] {
    return this.handlers.get(type) ?? [];
  }
}
