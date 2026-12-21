import { Inject, Injectable } from "@nestjs/common";
import { PrismaClient } from "@repo/db";
import { AppConfigService } from "../../common/config/config.module";
import type { AddressSnapshot } from "../addresses/addresses.service";
import type { NotificationJob, NotificationKind } from "./notifier.interface";
import {
  renderCustomizationApproved,
  renderCustomizationRejected,
  renderOrderConfirmed,
  renderRefundProcessed,
  type RenderedEmail,
} from "./templates/templates";

export interface ComposedEmail extends RenderedEmail {
  template: NotificationKind;
  userId: string | null;
  recipient: string;
}

@Injectable()
export class NotificationComposer {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly config: AppConfigService,
  ) {}

  compose(job: NotificationJob): Promise<ComposedEmail | null> {
    switch (job.kind) {
      case "order_confirmed":
        return this.orderConfirmed(job.orderId);
      case "customization_approved":
        return this.customizationApproved(job.customizationId);
      case "customization_rejected":
        return this.customizationRejected(job.customizationId);
      case "refund_processed":
        return this.refundProcessed(job.refundId);
    }
  }

  private get site() {
    return { storeName: this.config.get("STORE_NAME"), siteUrl: this.config.get("SITE_URL") };
  }

  private async orderConfirmed(orderId: string): Promise<ComposedEmail | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { user: true, items: { orderBy: { createdAt: "asc" } } },
    });
    if (!order || !order.paidAt) return null;

    const a = order.addressSnapshot as unknown as Partial<AddressSnapshot>;
    const mail = renderOrderConfirmed({
      ...this.site,
      orderNumber: order.orderNumber,
      orderUrl: `${this.site.siteUrl}/orders/${order.id}`,
      items: order.items.map((i) => ({ name: i.productName, size: i.size, qty: i.qty, lineTotal: i.lineTotal })),
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      discount: order.discount,
      total: order.total,
      shipTo: [a.receiverName, a.house, a.city, a.pincode].filter(Boolean).join(", "),
      hasMadeToOrder: order.items.some((i) => i.fulfillmentType === "MADE_TO_ORDER"),
    });
    return { template: "order_confirmed", userId: order.userId, recipient: order.user.email, ...mail };
  }

  private async customizationApproved(id: string): Promise<ComposedEmail | null> {
    const c = await this.prisma.customizationRequest.findUnique({
      where: { id },
      include: { user: true, product: { select: { name: true } } },
    });
    if (!c || c.status !== "APPROVED" || c.finalPrice === null || c.leadTime === null || !c.expiresAt) return null;
    if (c.expiresAt <= new Date()) return null;

    const mail = renderCustomizationApproved({
      ...this.site,
      productName: c.product.name,
      finalPrice: c.finalPrice,
      leadTimeDays: c.leadTime,
      expiresAt: c.expiresAt,
      note: c.adminNotes,
      customizationsUrl: `${this.site.siteUrl}/account/customizations`,
    });
    return { template: "customization_approved", userId: c.userId, recipient: c.user.email, ...mail };
  }

  private async customizationRejected(id: string): Promise<ComposedEmail | null> {
    const c = await this.prisma.customizationRequest.findUnique({
      where: { id },
      include: { user: true, product: { select: { name: true } } },
    });
    if (!c || c.status !== "REJECTED") return null;

    const mail = renderCustomizationRejected({
      ...this.site,
      productName: c.product.name,
      reason: c.adminNotes,
      customizationsUrl: `${this.site.siteUrl}/account/customizations`,
    });
    return { template: "customization_rejected", userId: c.userId, recipient: c.user.email, ...mail };
  }

  private async refundProcessed(id: string): Promise<ComposedEmail | null> {
    const refund = await this.prisma.refund.findUnique({
      where: { id },
      include: { payment: { include: { order: { include: { user: true } } } } },
    });
    if (!refund || refund.status !== "PROCESSED") return null;

    const { order } = refund.payment;
    const mail = renderRefundProcessed({
      ...this.site,
      orderNumber: order.orderNumber,
      amount: refund.amount,
      orderUrl: `${this.site.siteUrl}/orders/${order.id}`,
    });
    return { template: "refund_processed", userId: order.userId, recipient: order.user.email, ...mail };
  }
}