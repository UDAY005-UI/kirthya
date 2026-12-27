import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { UsersService } from '../users/users.service';
import { AdminProductListQueryDto, ProductBodyDto } from './catalog.dto';
import {
  ProductsService,
  type Paginated,
  type ProductDto,
} from './products.service';

@AdminOnly()
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly users: UsersService,
  ) {}

  @Get()
  list(
    @Query() query: AdminProductListQueryDto,
  ): Promise<Paginated<ProductDto>> {
    return this.products.adminList(query);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<ProductDto> {
    return this.products.adminGet(id);
  }

  @Post()
  async create(
    @CurrentUser() auth: AuthUser,
    @Body() body: ProductBodyDto,
  ): Promise<ProductDto> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.products.create(actor.id, body);
  }

  @Put(':id')
  async update(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
    @Body() body: ProductBodyDto,
  ): Promise<ProductDto> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.products.update(actor.id, id, body);
  }

  @Delete(':id')
  async archive(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<ProductDto> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.products.archive(actor.id, id);
  }
}
