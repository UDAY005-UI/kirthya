import { paymentVerifySchema } from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';

export const refundRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  items: z
    .array(
      z.object({
        orderItemId: z.string().min(1),
        qty: z.number().int().min(1),
      }),
    )
    .min(1)
    .optional(),
  includeShipping: z.boolean().default(false),
});

export type RefundRequest = z.infer<typeof refundRequestSchema>;

export class PaymentVerifyDto extends createZodDto(paymentVerifySchema) {}
export class RefundRequestDto extends createZodDto(refundRequestSchema) {}
