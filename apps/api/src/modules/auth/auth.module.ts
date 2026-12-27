import { Global, Module } from '@nestjs/common';
import { ClerkAuthGuard } from './clerk-auth.guard';
import { ClerkTokenVerifier } from './clerk-token.verifier';
import { RolesGuard } from './roles.guard';

@Global()
@Module({
  providers: [ClerkTokenVerifier, ClerkAuthGuard, RolesGuard],
  exports: [ClerkTokenVerifier, ClerkAuthGuard, RolesGuard],
})
export class AuthModule {}
