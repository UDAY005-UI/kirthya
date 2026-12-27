import { addressSchema, addressUpdateSchema } from '@repo/shared';
import { createZodDto } from '../../common/validation/zod-dto';

export class AddressDto extends createZodDto(addressSchema) {}
export class AddressUpdateDto extends createZodDto(addressUpdateSchema) {}
