import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { Category } from '@repo/db';
import { Public } from '../auth/public.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { CategoryCreateDto, CategoryUpdateDto } from './catalog.dto';
import { CategoriesService, type CategoryNode } from './categories.service';

@Controller()
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get('categories')
  tree(): Promise<CategoryNode[]> {
    return this.categories.getTree();
  }

  @AdminOnly()
  @Get('admin/categories')
  listAll(): Promise<Category[]> {
    return this.categories.listAll();
  }

  @AdminOnly()
  @Post('admin/categories')
  create(@Body() body: CategoryCreateDto): Promise<Category> {
    return this.categories.create(body);
  }

  @AdminOnly()
  @Patch('admin/categories/:id')
  update(
    @Param('id') id: string,
    @Body() body: CategoryUpdateDto,
  ): Promise<Category> {
    return this.categories.update(id, body);
  }
}
