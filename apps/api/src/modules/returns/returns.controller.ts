import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import type { Shipment } from "@repo/db";
import type { OrderStatus } from "@repo/shared";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { AdminOnly } from "../auth/roles.decorator";
import { UsersService } from "../users/users.service";
import { ReturnRejectDto, ReturnRequestDto } from "./returns.dto";
import { ReturnsService } from "./returns.service";

@Controller()
export class ReturnsController {
  constructor(
    private readonly returns: ReturnsService,
    private readonly users: UsersService,
  ) {}

  @Post("orders/:orderId/returns")
  @HttpCode(200)
  async request(
    @CurrentUser() auth: AuthUser,
    @Param("orderId") orderId: string,
    @Body() body: ReturnRequestDto,
  ): Promise<{ orderId: string; status: OrderStatus }> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.returns.request(user.id, orderId, body);
  }

  @AdminOnly()
  @Post("admin/orders/:orderId/returns/approve")
  @HttpCode(200)
  async approve(@CurrentUser() auth: AuthUser, @Param("orderId") orderId: string): Promise<Shipment> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.returns.approve(actor.id, orderId);
  }

  @AdminOnly()
  @Post("admin/orders/:orderId/returns/reject")
  @HttpCode(200)
  async reject(
    @CurrentUser() auth: AuthUser,
    @Param("orderId") orderId: string,
    @Body() body: ReturnRejectDto,
  ): Promise<{ orderId: string; status: OrderStatus }> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.returns.reject(actor.id, orderId, body.reason);
  }
}