import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { MONITORING_WINDOWS } from '@lingdian/contracts';
import { ObservabilityClient } from '../system-log/observability-client';
import { MetricsService } from './metrics.service';

@Injectable()
export class PerformancePublisher implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(private readonly metrics: MetricsService, private readonly observability: ObservabilityClient) {}

  onApplicationBootstrap() {
    if (!this.observability.canPublish) return;
    const publish = () => void this.observability.publishMetrics(MONITORING_WINDOWS.map((minutes) => this.metrics.monitoring(minutes)));
    publish();
    this.timer = setInterval(publish, 15_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
