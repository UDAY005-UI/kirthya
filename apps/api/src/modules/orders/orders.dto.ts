import { checkoutRequestSchema } from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export class CheckoutDto extends createZodDto(checkoutRequestSchema) {}
export class OrderListQueryDto extends createZodDto(orderListQuerySchema) {}
