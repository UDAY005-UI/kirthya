import { z } from "zod";
import { createZodDto } from "../../common/validation/zod-dto";

export const MEDIA_PURPOSES = ["product", "customization"] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

export const signUploadSchema = z.object({
  purpose: z.enum(MEDIA_PURPOSES).default("product"),
});

export class SignUploadDto extends createZodDto(signUploadSchema) {}