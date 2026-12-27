import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { ProductListQueryDto } from './catalog.dto';
import {
  ProductsService,
  type Paginated,
  type ProductDto,
} from './products.service';

@Public()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@Query() query: ProductListQueryDto): Promise<Paginated<ProductDto>> {
    return this.products.listPublic(query);
  }

  @Get(':slug')
  detail(@Param('slug') slug: string): Promise<ProductDto> {
    return this.products.getPublicBySlug(slug);
  }
}
