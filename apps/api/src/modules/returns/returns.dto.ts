import { z } from "zod";
import { createZodDto } from "../../common/validation/zod-dto";

export const returnRequestSchema = z.object({
  itemIds: z.array(z.string().min(1)).min(1).max(20),
  reason: z.string().trim().min(3).max(500),
});

export const returnRejectSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;

export class ReturnRequestDto extends createZodDto(returnRequestSchema) {}
export class ReturnRejectDto extends createZodDto(returnRejectSchema) {}