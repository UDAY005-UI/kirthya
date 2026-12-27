import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { Shipment } from '@repo/db';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { UsersService } from '../users/users.service';
import { ShippingService } from './shipping.service';

@AdminOnly()
@Controller('admin')
export class ShippingController {
  constructor(
    private readonly shipping: ShippingService,
    private readonly users: UsersService,
  ) {}

  @Post('orders/:orderId/start-production')
  @HttpCode(200)
  async startProduction(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
  ): Promise<{ ok: true }> {
    const actor = await this.users.ensureUser(auth.clerkId);
    await this.shipping.startProduction(orderId, actor.id);
    return { ok: true };
  }

  @Post(['orders/:orderId/shipment', 'orders/:orderId/ready-to-ship'])
  @HttpCode(200)
  async createShipment(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
  ): Promise<Shipment> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.shipping.createShipment(orderId, { actorId: actor.id });
  }

  @Get('shipments/pending')
  pending() {
    return this.shipping.listIncomplete();
  }

  @Get('shipments/:id/label')
  async label(@Param('id') id: string): Promise<{ labelUrl: string }> {
    return { labelUrl: await this.shipping.getLabelUrl(id) };
  }

  @Get('shipments/:id/manifest')
  async manifest(@Param('id') id: string): Promise<{ manifestUrl: string }> {
    return { manifestUrl: await this.shipping.getManifestUrl(id) };
  }

  @Get('shipping/wallet')
  async wallet(): Promise<{ balanceInr: number }> {
    return { balanceInr: await this.shipping.getWalletBalance() };
  }
}
