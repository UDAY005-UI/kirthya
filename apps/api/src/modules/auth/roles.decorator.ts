import { SetMetadata } from '@nestjs/common';
import type { AppRole } from './auth.types';

export const ROLES_KEY = 'auth:roles';

export const Roles = (...roles: AppRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

export const AdminOnly = (): MethodDecorator & ClassDecorator => Roles('ADMIN');
