import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { Address } from '@repo/db';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from '../users/users.service';
import { AddressDto, AddressUpdateDto } from './addresses.dto';
import { AddressesService } from './addresses.service';

@Controller('addresses')
export class AddressesController {
  constructor(
    private readonly addresses: AddressesService,
    private readonly users: UsersService,
  ) {}

  @Get()
  async list(@CurrentUser() auth: AuthUser): Promise<Address[]> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.addresses.list(user.id);
  }

  @Get(':id')
  async get(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<Address> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.addresses.get(user.id, id);
  }

  @Post()
  async create(
    @CurrentUser() auth: AuthUser,
    @Body() body: AddressDto,
  ): Promise<Address> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.addresses.create(user.id, body);
  }

  @Patch(':id')
  async update(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
    @Body() body: AddressUpdateDto,
  ): Promise<Address> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.addresses.update(user.id, id, body);
  }

  @Post(':id/default')
  @HttpCode(200)
  async setDefault(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<Address> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.addresses.setDefault(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    const user = await this.users.ensureUser(auth.clerkId);
    await this.addresses.remove(user.id, id);
  }
}
