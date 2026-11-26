import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SystemLogAdminController, SystemLogClientController } from './system-log.controller';
import { SystemLogService } from './system-log.service';
import { ErrorEventsController } from './error-events.controller';
import { ObservabilityModule } from './observability.module';

@Module({
  imports: [AuthModule, ObservabilityModule],
  controllers: [SystemLogClientController, SystemLogAdminController, ErrorEventsController],
  providers: [SystemLogService],
  exports: [SystemLogService],
})
export class SystemLogModule {}
