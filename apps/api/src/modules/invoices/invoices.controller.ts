import { Controller, Get, Param, StreamableFile } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { UsersService } from '../users/users.service';
import { InvoicesService, type InvoiceFile } from './invoices.service';

function toFile(file: InvoiceFile): StreamableFile {
  const name = `invoice-${file.number.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
  return new StreamableFile(file.pdf, {
    type: 'application/pdf',
    disposition: `attachment; filename="${name}"`,
  });
}

@Controller()
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly users: UsersService,
  ) {}

  @Get('orders/:orderId/invoice')
  async mine(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
  ): Promise<StreamableFile> {
    const user = await this.users.ensureUser(auth.clerkId);
    return toFile(await this.invoices.getForUser(user.id, orderId));
  }

  @AdminOnly()
  @Get('admin/orders/:orderId/invoice')
  async forAdmin(@Param('orderId') orderId: string): Promise<StreamableFile> {
    return toFile(await this.invoices.getForAdmin(orderId));
  }
}
