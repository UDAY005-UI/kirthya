import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AdminProductsController } from './admin-products.controller';
import { CatalogCacheService } from './catalog-cache.service';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [UsersModule],
  controllers: [
    CategoriesController,
    ProductsController,
    AdminProductsController,
  ],
  providers: [CatalogCacheService, CategoriesService, ProductsService],
  exports: [CatalogCacheService, CategoriesService, ProductsService],
})
export class CatalogModule {}
