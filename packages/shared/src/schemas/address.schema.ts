import { z } from "zod";
import { INDIAN_PHONE_REGEX } from "../constants.js";
import { PINCODE_REGEX } from "../pincode.js";

export const pincodeSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(PINCODE_REGEX, "Enter a valid 6-digit pincode"));

export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(INDIAN_PHONE_REGEX, "Enter a valid Indian mobile number"));

export const addressSchema = z.object({
  receiverName: z.string().trim().min(2).max(100),
  receiverPhone: phoneSchema,
  house: z.string().trim().min(1).max(200),
  street: z.string().trim().max(200).optional(),
  area: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  pincode: pincodeSchema,
  formatted: z.string().max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof addressSchema>;

export const addressUpdateSchema = addressSchema.partial();
export type AddressUpdateInput = z.infer<typeof addressUpdateSchema>;