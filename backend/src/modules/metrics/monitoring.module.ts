import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MetricsModule } from './metrics.module';
import { MonitoringController } from './monitoring.controller';
import { MonitoringAlertsController } from './monitoring-alerts.controller';
import { ObservabilityModule } from '../system-log/observability.module';
import { PerformancePublisher } from './performance-publisher';

@Module({
  imports: [AuthModule, MetricsModule, ObservabilityModule],
  controllers: [MonitoringController, MonitoringAlertsController],
  providers: [PerformancePublisher],
})
export class MonitoringModule {}
