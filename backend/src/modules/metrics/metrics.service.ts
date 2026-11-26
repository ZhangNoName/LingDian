import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { MonitoringSnapshot, MonitoringWindow } from '@lingdian/contracts';
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from '@prometheus-io/client';
import { HTTP_LATENCY_BUCKETS, PerformanceWindow } from './performance-window';

export type HttpMetricLabels = {
  method: string;
  route: string;
  statusCode: string;
};

@Injectable()
export class MetricsService implements OnModuleDestroy {
  readonly registry = new Registry();
  private readonly requests = new Counter({
    name: 'lingdian_http_requests_total',
    help: 'Total number of HTTP responses produced by the LingDian API.',
    labelNames: ['method', 'route', 'status_code'] as const,
    registers: [this.registry],
  });
  private readonly duration = new Histogram({
    name: 'lingdian_http_request_duration_seconds',
    help: 'LingDian API HTTP response duration in seconds.',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: HTTP_LATENCY_BUCKETS,
    registers: [this.registry],
  });
  private readonly performanceWindow = new PerformanceWindow();
  private previousCpu = process.cpuUsage();
  private previousSampleTime = performance.now();
  private cpuPercent: number | null = null;
  private readonly cpuTimer = setInterval(() => this.sampleCpu(), 10_000).unref();

  constructor() {
    this.registry.setDefaultLabels({ service: 'lingdian-api' });
    collectDefaultMetrics({ register: this.registry });
  }

  observeHttpRequest(labels: HttpMetricLabels, durationSeconds: number): void {
    const metricLabels = {
      method: labels.method,
      route: labels.route,
      status_code: labels.statusCode,
    };
    this.requests.inc(metricLabels);
    this.duration.observe(metricLabels, durationSeconds);
    this.performanceWindow.observe(labels, durationSeconds);
  }

  monitoring(minutes: MonitoringWindow): MonitoringSnapshot {
    return {
      ...this.performanceWindow.summarize(minutes),
      runtime: {
        cpuPercent: this.cpuPercent,
        rssBytes: process.memoryUsage.rss(),
        uptimeSeconds: Math.floor(process.uptime()),
      },
    };
  }

  onModuleDestroy() {
    clearInterval(this.cpuTimer);
  }

  private sampleCpu() {
    const now = performance.now();
    const cpu = process.cpuUsage();
    const elapsed = (now - this.previousSampleTime) * 1_000;
    const used = cpu.user - this.previousCpu.user + cpu.system - this.previousCpu.system;
    this.cpuPercent = elapsed > 0 ? used / elapsed * 100 : null;
    this.previousCpu = cpu;
    this.previousSampleTime = now;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }
}
