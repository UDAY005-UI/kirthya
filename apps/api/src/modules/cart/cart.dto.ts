import {
  cartMergeSchema,
  cartQuoteRequestSchema,
  cartUpdateSchema,
} from '@repo/shared';
import { createZodDto } from '../../common/validation/zod-dto';

export class CartQuoteDto extends createZodDto(cartQuoteRequestSchema) {}
export class CartUpdateDto extends createZodDto(cartUpdateSchema) {}
export class CartMergeDto extends createZodDto(cartMergeSchema) {}
