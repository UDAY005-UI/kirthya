import {
  CUSTOMIZATION_STATUSES,
  customizationApprovalSchema,
  customizationRejectionSchema,
  customizationRequestSchema,
} from "@repo/shared";
import { z } from "zod";
import { createZodDto } from "../../common/validation/zod-dto";

const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};

export const customizationListQuerySchema = z.object(paging);
export const adminCustomizationListQuerySchema = z.object({
  ...paging,
  status: z.enum(CUSTOMIZATION_STATUSES).optional(),
});

export class CustomizationRequestDto extends createZodDto(customizationRequestSchema) {}
export class CustomizationApprovalDto extends createZodDto(customizationApprovalSchema) {}
export class CustomizationRejectionDto extends createZodDto(customizationRejectionSchema) {}
export class CustomizationListQueryDto extends createZodDto(customizationListQuerySchema) {}
export class AdminCustomizationListQueryDto extends createZodDto(adminCustomizationListQuerySchema) {}