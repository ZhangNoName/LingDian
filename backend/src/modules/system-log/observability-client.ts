import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MonitoringSnapshot, MonitoringWindow, OperationalAlerts, OperationalErrorGroups } from '@lingdian/contracts';
import type { SystemLog } from '@lingdian/db';

const code = /^[A-Za-z0-9._:-]{1,64}$/;
const route = /^\/[A-Za-z0-9._:/{}-]{0,159}$/;
const tokenPattern = /^[A-Za-z0-9_-]{32,128}$/;
const service = 'lingdian-api';

function safeCode(value: unknown): string | undefined {
  return typeof value === 'string' && code.test(value) ? value : undefined;
}

@Injectable()
export class ObservabilityClient {
  private readonly logger = new Logger(ObservabilityClient.name);
  private readonly url?: string;
  private readonly writeToken?: string;
  private readonly readToken?: string;
  private readonly release?: string;
  private inflight = 0;
  private nextWarningAt = 0;

  constructor(config: ConfigService) {
    const configured = config.get<string>('OBSERVABILITY_SERVICE_URL')?.trim();
    this.writeToken = config.get<string>('OBSERVABILITY_WRITE_TOKEN')?.trim() || undefined;
    this.readToken = config.get<string>('OBSERVABILITY_READ_TOKEN')?.trim() || undefined;
    this.release = safeCode(config.get('OBSERVABILITY_RELEASE'));
    if (!configured && !this.writeToken && !this.readToken) return;
    if (!configured || (!this.writeToken && !this.readToken)
      || [this.writeToken, this.readToken].some((token) => token && !tokenPattern.test(token))
      || (this.writeToken && this.readToken === this.writeToken)) {
      throw Error('Invalid observability service settings');
    }
    const endpoint = URL.parse(configured);
    if (!endpoint || endpoint.username || endpoint.password || endpoint.search || endpoint.hash
      || (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)))) {
      throw Error('OBSERVABILITY_SERVICE_URL must be HTTPS or a local HTTP address');
    }
    this.url = endpoint.href.replace(/\/+$/, '');
  }

  publish(log: SystemLog, details?: Record<string, unknown>) {
    if (!this.canPublish || log.level === 'INFO' || /^\/api\/admin\/(monitoring|error-events|alerts|system-logs)(?:\/|$)/.test(log.path ?? '')
      || !code.test(log.event) || this.inflight >= 8) return;
    const status = log.statusCode ?? details?.statusCode;
    const event = {
      id: log.id,
      service,
      source: log.source.toLowerCase().replaceAll('_', '-'),
      level: log.level,
      event: log.event,
      errorType: safeCode(details?.errorType),
      route: log.source === 'SERVER' && log.path && route.test(log.path) ? log.path : undefined,
      method: log.method && /^[A-Z]{1,16}$/.test(log.method) ? log.method : undefined,
      statusCode: typeof status === 'number' && Number.isInteger(status) && status >= 100 && status < 600 ? status : undefined,
      requestId: safeCode(log.requestId),
      release: this.release,
    };
    this.inflight += 1;
    void this.post('/v1/events', { events: [event] }).finally(() => { this.inflight -= 1; });
  }

  get canPublish() {
    return !!(this.url && this.writeToken);
  }

  publishMetrics(snapshots: MonitoringSnapshot[]) {
    return this.post('/v1/metrics', { service, snapshots });
  }

  async monitoring(minutes: MonitoringWindow): Promise<MonitoringSnapshot | null> {
    if (!this.readToken) return null;
    const value = await this.get<{ project: string; environment: string; snapshot: MonitoringSnapshot | null; stale: boolean }>(
      `/v1/metrics?service=${service}&minutes=${minutes}`,
    );
    if (!value.snapshot) return null;
    if (value.snapshot.minutes !== minutes || !Array.isArray(value.snapshot.points) || !Array.isArray(value.snapshot.slowRoutes)) {
      throw new ServiceUnavailableException('独立观测服务的性能快照无效。');
    }
    return {
      ...value.snapshot,
      observability: { project: value.project, environment: value.environment, service, stale: value.stale },
    };
  }

  async alerts(): Promise<OperationalAlerts> {
    if (!this.readToken) return { configured: false };
    const data = await this.get<Omit<Extract<OperationalAlerts, { configured: true }>, 'configured'>>('/v1/alerts?sinceHours=24&limit=100');
    if (!Array.isArray(data.items) || !Number.isInteger(data.active)) throw new ServiceUnavailableException('独立观测服务的告警数据无效。');
    return { ...data, configured: true };
  }

  async groups(): Promise<OperationalErrorGroups> {
    if (!this.readToken) return { configured: false };
    const data = await this.get<Omit<Extract<OperationalErrorGroups, { configured: true }>, 'configured'>>('/v1/groups?sinceHours=24&limit=50');
    if (!Array.isArray(data.items)) throw new ServiceUnavailableException('独立观测服务的事件数据无效。');
    return { ...data, configured: true };
  }

  private async get<T extends { project: string; environment: string }>(path: string): Promise<T> {
    try {
      const response = await fetch(`${this.url}${path}`, {
        headers: { Authorization: `Bearer ${this.readToken}` },
        redirect: 'error',
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw Error();
      }
      const data = await response.json() as T;
      if (!data || typeof data.project !== 'string' || typeof data.environment !== 'string') throw Error();
      return data;
    } catch {
      throw new ServiceUnavailableException('独立观测服务暂不可用。');
    }
  }

  private async post(path: string, data: object) {
    if (!this.canPublish) return;
    try {
      const response = await fetch(`${this.url}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.writeToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        redirect: 'error',
        signal: AbortSignal.timeout(2_000),
      });
      await response.body?.cancel();
      if (!response.ok) throw Error();
    } catch {
      if (Date.now() < this.nextWarningAt) return;
      this.nextWarningAt = Date.now() + 60_000;
      this.logger.warn('Could not publish telemetry to the observability service');
    }
  }
}
