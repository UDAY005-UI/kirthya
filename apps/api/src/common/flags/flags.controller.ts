import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../../modules/auth/auth.types';
import { CurrentUser } from '../../modules/auth/current-user.decorator';
import { AdminOnly } from '../../modules/auth/roles.decorator';
import { UsersService } from '../../modules/users/users.service';
import { NotFoundError } from '../errors/domain-errors';
import { createZodDto } from '../validation/zod-dto';
import { FlagsService, isFlagName, type FlagState } from './flags.service';

class SetFlagDto extends createZodDto(z.object({ enabled: z.boolean() })) {}

@AdminOnly()
@Controller('admin/flags')
export class FlagsController {
  constructor(
    private readonly flags: FlagsService,
    private readonly users: UsersService,
  ) {}

  @Get()
  list(): Promise<FlagState[]> {
    return this.flags.list();
  }

  @Put(':name')
  async set(
    @CurrentUser() auth: AuthUser,
    @Param('name') name: string,
    @Body() body: SetFlagDto,
  ): Promise<FlagState> {
    if (!isFlagName(name)) throw new NotFoundError('Feature flag', name);
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.flags.set(name, body.enabled, actor.id);
  }
}
