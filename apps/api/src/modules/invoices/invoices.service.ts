import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient, type Invoice } from '@repo/db';
import { AppConfigService } from '../../common/config/config.module';
import {
  ConflictError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import { isUniqueViolation } from '../../common/prisma/prisma-errors';
import {
  buildInvoiceData,
  financialYear,
  formatInvoiceNumber,
  type InvoiceData,
} from './gst';
import { renderInvoicePdf } from './invoice.pdf';

export interface InvoiceFile {
  number: string;
  pdf: Buffer;
}

const NOT_INVOICEABLE = new Set(['PENDING_PAYMENT', 'CANCELLED', 'REFUNDED']);

type OrderForInvoice = Prisma.OrderGetPayload<{ include: { items: true } }>;

@Injectable()
export class InvoicesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly config: AppConfigService,
  ) {}

  getForUser(userId: string, orderId: string): Promise<InvoiceFile> {
    return this.get(orderId, userId);
  }

  getForAdmin(orderId: string): Promise<InvoiceFile> {
    return this.get(orderId);
  }

  private async get(orderId: string, userId?: string): Promise<InvoiceFile> {
    const order = await this.prisma.order.findFirst({
      where: userId ? { id: orderId, userId } : { id: orderId },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (!order) throw new NotFoundError('Order', orderId);

    const invoice =
      (await this.prisma.invoice.findUnique({ where: { orderId } })) ??
      (await this.issue(order));
    return {
      number: invoice.number,
      pdf: await renderInvoicePdf(invoice.data as unknown as InvoiceData),
    };
  }

  private async issue(order: OrderForInvoice): Promise<Invoice> {
    if (!order.paidAt || NOT_INVOICEABLE.has(order.status)) {
      throw new ConflictError('An invoice is available once the order is paid');
    }

    const issuedAt = order.paidAt;
    const fy = financialYear(issuedAt);
    const seller = {
      name: this.config.getOrThrow('SELLER_NAME'),
      address: this.config.getOrThrow('SELLER_ADDRESS'),
      state: this.config.getOrThrow('SELLER_STATE'),
      gstin: this.config.get('SELLER_GSTIN') ?? null,
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const counter = await tx.invoiceCounter.upsert({
          where: { fy },
          create: { fy, last: 1 },
          update: { last: { increment: 1 } },
        });
        const number = formatInvoiceNumber(fy, counter.last);

        const data = buildInvoiceData({
          number,
          issuedAt,
          orderNumber: order.orderNumber,
          seller,
          address: order.addressSnapshot as Record<string, string>,
          items: order.items.map((i) => ({
            name: i.productName,
            sku: i.sku,
            hsn: i.hsnCode,
            qty: i.qty,
            unitPrice: i.unitPrice,
            lineTotal: i.lineTotal,
          })),
          shippingFee: order.shippingFee,
          discount: order.discount,
          orderTotal: order.total,
        });

        return tx.invoice.create({
          data: {
            orderId: order.id,
            number,
            fy,
            issuedAt,
            data: data as unknown as Prisma.InputJsonValue,
          },
        });
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const existing = await this.prisma.invoice.findUnique({
        where: { orderId: order.id },
      });
      if (existing) return existing;
      throw err;
    }
  }
}
