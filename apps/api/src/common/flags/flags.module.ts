import { Global, Module } from '@nestjs/common';
import { UsersModule } from '../../modules/users/users.module';
import { FeatureFlagGuard } from './feature-flag.guard';
import { FlagsController } from './flags.controller';
import { FlagsService } from './flags.service';

@Global()
@Module({
  imports: [UsersModule],
  controllers: [FlagsController],
  providers: [FlagsService, FeatureFlagGuard],
  exports: [FlagsService, FeatureFlagGuard],
})
export class FlagsModule {}
