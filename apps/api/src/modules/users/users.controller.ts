import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@repo/db';
import { phoneSchema } from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from './users.service';

export interface MeResponse {
  id: string;
  email: string;
  phone: string | null;
  name: string | null;
  role: 'ADMIN' | 'CUSTOMER';
  createdAt: string;
}

const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Enter your full name')
      .max(100, 'Name is too long')
      .optional(),
    phone: phoneSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.phone !== undefined, {
    message: 'Nothing to update',
  });

class UpdateProfileDto extends createZodDto(updateProfileSchema) {}

const toMe = (user: User): MeResponse => ({
  id: user.id,
  email: user.email,
  phone: user.phone,
  name: user.name,
  role: user.role,
  createdAt: user.createdAt.toISOString(),
});

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  async me(@CurrentUser() auth: AuthUser): Promise<MeResponse> {
    return toMe(await this.users.ensureUser(auth.clerkId));
  }

  @Patch('me')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async update(
    @CurrentUser() auth: AuthUser,
    @Body() body: UpdateProfileDto,
  ): Promise<MeResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return toMe(await this.users.updateProfile(user.id, body));
  }
}
