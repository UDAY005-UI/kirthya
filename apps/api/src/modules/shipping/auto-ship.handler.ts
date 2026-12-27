import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import { AppConfigService } from '../../common/config/config.module';
import { OutboxHandlerRegistry } from '../outbox/outbox-handler.registry';
import type {
  OrderPaidPayload,
  OutboxHandler,
  OutboxMessage,
} from '../outbox/outbox.types';
import { ShippingService } from './shipping.service';

@Injectable()
export class AutoShipHandler implements OutboxHandler, OnModuleInit {
  private readonly logger = new Logger(AutoShipHandler.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly config: AppConfigService,
    private readonly shipping: ShippingService,
    private readonly registry: OutboxHandlerRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register('order.paid', this);
  }

  async handle(message: OutboxMessage): Promise<void> {
    if (!this.config.get('AUTO_SHIP_ENABLED')) return;

    const { orderId } = message.payload as OrderPaidPayload;
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true, items: { select: { fulfillmentType: true } } },
    });
    if (!order || order.status !== 'PAID') return;
    if (!order.items.every((i) => i.fulfillmentType === 'READY_STOCK')) return;

    try {
      await this.shipping.createShipment(orderId);
    } catch (err) {
      this.logger.warn(
        `Auto-ship for order ${orderId} did not complete: ${(err as Error).message}`,
      );
    }
  }
}
