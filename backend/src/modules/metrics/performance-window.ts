import type { MonitoringLatency, MonitoringSnapshot, MonitoringWindow } from '@lingdian/contracts';
import type { HttpMetricLabels } from './metrics.service';

export const HTTP_LATENCY_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const MINUTE = 60_000;
const RETENTION = 60;

type Counts = { requests: number; serverErrors: number; totalSeconds: number };
type RouteCounts = Counts & { method: string; route: string };
type Minute = Counts & {
  index: number;
  histogram: number[];
  routes: Map<string, RouteCounts>;
};

function createCounts(): Counts {
  return { requests: 0, serverErrors: 0, totalSeconds: 0 };
}

function countRequest(counts: Counts, seconds: number, serverError: boolean) {
  counts.requests += 1;
  counts.totalSeconds += seconds;
  if (serverError) counts.serverErrors += 1;
}

function latency(histogram: number[], requests: number): MonitoringLatency {
  if (!requests) return { p95Ms: null, p95Capped: false };
  const rank = requests * 0.95;
  let cumulative = 0;
  for (const [index, upper] of HTTP_LATENCY_BUCKETS.entries()) {
    const count = histogram[index];
    if (cumulative + count >= rank) {
      const lower = HTTP_LATENCY_BUCKETS[index - 1] ?? 0;
      const estimate = lower + (upper - lower) * (rank - cumulative) / count;
      return { p95Ms: Math.round(estimate * 1_000), p95Capped: false };
    }
    cumulative += count;
  }
  return { p95Ms: HTTP_LATENCY_BUCKETS[HTTP_LATENCY_BUCKETS.length - 1] * 1_000, p95Capped: true };
}

export class PerformanceWindow {
  private readonly samples = new Array<Minute | undefined>(RETENTION);

  constructor(private readonly collectingSince = Date.now()) {}

  observe({ method, route, statusCode }: HttpMetricLabels, seconds: number, now = Date.now()) {
    if (!route.startsWith('/api/') || /^\/api\/admin\/(monitoring|error-events|alerts|system-logs)(?:\/|$)/.test(route)
      || route === '/api/health' || route.startsWith('/api/health/') || route === '/api/metrics') return;

    const index = Math.floor(now / MINUTE);
    const slot = index % RETENTION;
    let sample = this.samples[slot];
    if (sample?.index !== index) {
      sample = { index, ...createCounts(), histogram: HTTP_LATENCY_BUCKETS.map(() => 0), routes: new Map() };
      this.samples[slot] = sample;
    }
    const serverError = Number(statusCode) >= 500;
    countRequest(sample, seconds, serverError);
    const band = HTTP_LATENCY_BUCKETS.findIndex((upper) => seconds <= upper);
    if (band !== -1) sample.histogram[band] += 1;

    const key = `${method} ${route}`;
    let endpoint = sample.routes.get(key);
    if (!endpoint) {
      endpoint = { method, route, ...createCounts() };
      sample.routes.set(key, endpoint);
    }
    countRequest(endpoint, seconds, serverError);
  }

  summarize(minutes: MonitoringWindow, now = Date.now()): Omit<MonitoringSnapshot, 'runtime'> {
    const latest = Math.floor(now / MINUTE);
    const first = Math.max(latest - minutes + 1, Math.floor(this.collectingSince / MINUTE));
    const histogram = HTTP_LATENCY_BUCKETS.map(() => 0);
    const totals = createCounts();
    const routes = new Map<string, RouteCounts>();
    const points: MonitoringSnapshot['points'] = [];
    for (let index = first; index <= latest; index += 1) {
      const stored = this.samples[index % RETENTION];
      const sample = stored?.index === index ? stored : undefined;
      const requests = sample?.requests ?? 0;
      const serverErrors = sample?.serverErrors ?? 0;
      points.push({
        minute: new Date(index * MINUTE).toISOString(),
        requests,
        serverErrors,
        ...latency(sample?.histogram ?? histogram, requests),
      });
      if (!sample) continue;

      totals.requests += requests;
      totals.serverErrors += serverErrors;
      totals.totalSeconds += sample.totalSeconds;
      sample.histogram.forEach((count, band) => { histogram[band] += count; });
      for (const [key, item] of sample.routes) {
        const route = routes.get(key);
        if (route) {
          route.requests += item.requests;
          route.serverErrors += item.serverErrors;
          route.totalSeconds += item.totalSeconds;
        } else {
          routes.set(key, { ...item });
        }
      }
    }

    const slowRoutes = [...routes.values()]
      .sort((a, b) => b.totalSeconds / b.requests - a.totalSeconds / a.requests
        || b.requests - a.requests || a.route.localeCompare(b.route) || a.method.localeCompare(b.method))
      .slice(0, 10)
      .map(({ method, route, requests, serverErrors, totalSeconds }) => ({
        method, route, requests, serverErrors, averageMs: Math.round(totalSeconds * 1_000 / requests),
      }));

    return {
      updatedAt: new Date(now).toISOString(),
      collectingSince: new Date(this.collectingSince).toISOString(),
      minutes,
      requests: totals.requests,
      serverErrors: totals.serverErrors,
      averageMs: totals.requests ? Math.round(totals.totalSeconds * 1_000 / totals.requests) : null,
      ...latency(histogram, totals.requests),
      points,
      slowRoutes,
    };
  }
}
