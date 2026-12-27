import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import type { Job } from 'bullmq';
import { QUEUES } from '../../common/queue/queue.module';
import { MarkOrderPaidService } from './mark-order-paid.service';
import { RefundsService } from './refunds.service';
import {
  toGatewayPayment,
  type RazorpayPaymentEntity,
  type RazorpayRefundEntity,
} from './razorpay.gateway';

interface EventBody {
  payload?: {
    payment?: { entity?: RazorpayPaymentEntity };
    refund?: { entity?: RazorpayRefundEntity };
  };
}

@Processor(QUEUES.RAZORPAY_WEBHOOKS)
export class RazorpayWebhookProcessor extends WorkerHost {
  private readonly logger = new Logger(RazorpayWebhookProcessor.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly markPaid: MarkOrderPaidService,
    private readonly refunds: RefundsService,
  ) {
    super();
  }

  async process(job: Job<{ eventId: string }>): Promise<void> {
    await this.processEvent(job.data.eventId);
  }

  async processEvent(eventId: string): Promise<void> {
    const event = await this.prisma.paymentWebhookEvent.findUnique({
      where: { eventId },
    });
    if (!event || event.processed) return;

    try {
      const note = await this.dispatch(event.type, event.payload as EventBody);
      await this.prisma.paymentWebhookEvent.update({
        where: { id: event.id },
        data: { processed: true, processedAt: new Date(), error: note },
      });
    } catch (err) {
      await this.prisma.paymentWebhookEvent
        .update({
          where: { id: event.id },
          data: { error: (err as Error).message.slice(0, 500) },
        })
        .catch(() => undefined);
      throw err;
    }
  }

  private async dispatch(
    type: string,
    body: EventBody,
  ): Promise<string | null> {
    switch (type) {
      case 'payment.authorized':
      case 'payment.captured':
      case 'payment.failed':
      case 'order.paid': {
        const entity = body.payload?.payment?.entity;
        if (!entity) return 'no payment entity in payload';

        const attempt = await this.prisma.payment.findFirst({
          where: { rpOrderId: entity.order_id },
          select: { orderId: true },
        });
        if (!attempt) {
          this.logger.warn(
            `No order for Razorpay order ${entity.order_id} (event ${type})`,
          );
          return `no order for razorpay order ${entity.order_id}`;
        }
        await this.markPaid.markOrderPaid(
          attempt.orderId,
          toGatewayPayment(entity),
          'webhook',
        );
        return null;
      }

      case 'refund.created':
      case 'refund.processed':
      case 'refund.failed': {
        const entity = body.payload?.refund?.entity;
        if (!entity) return 'no refund entity in payload';
        await this.refunds.syncFromGateway(entity);
        return null;
      }

      default:
        return `ignored event type ${type}`;
    }
  }
}
