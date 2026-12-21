import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import type { Job } from "bullmq";
import { IllegalStateTransitionError } from "../../common/errors/domain-errors";
import { QUEUES } from "../../common/queue/queue.module";
import { ShippingService } from "./shipping.service";

type RetryJob = Job<{ orderId: string; itemIds?: string[] }>;

@Processor(QUEUES.SHIPMENTS)
export class ShipmentRetryProcessor extends WorkerHost {
  private readonly logger = new Logger(ShipmentRetryProcessor.name);

  constructor(private readonly shipping: ShippingService) {
    super();
  }

  async process(job: RetryJob): Promise<void> {
    const { orderId, itemIds } = job.data;
    try {
      if (job.name === "create-return") {
        await this.shipping.createReturnShipment(orderId, itemIds ?? [], null, { enqueueRetry: false });
      } else {
        await this.shipping.createShipment(orderId, { enqueueRetry: false });
      }
    } catch (err) {
      if (err instanceof IllegalStateTransitionError) {
        this.logger.log(`Dropping ${job.name} for order ${orderId}: ${err.message}`);
        return;
      }
      throw err;
    }
  }
}