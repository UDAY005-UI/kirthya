import { Global, Module } from '@nestjs/common';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { OutboxProcessor } from './outbox.processor';
import { OutboxService } from './outbox.service';

@Global()
@Module({
  providers: [OutboxService, OutboxHandlerRegistry, OutboxProcessor],
  exports: [OutboxService, OutboxHandlerRegistry],
})
export class OutboxModule {}
