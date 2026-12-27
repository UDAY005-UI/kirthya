import { Module } from '@nestjs/common';
import { ClerkWebhookController } from './clerk-webhook.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController, ClerkWebhookController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
