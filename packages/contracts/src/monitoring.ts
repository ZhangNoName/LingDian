export const MONITORING_WINDOWS = [15, 60] as const;
export type MonitoringWindow = typeof MONITORING_WINDOWS[number];

export interface MonitoringLatency {
  p95Ms: number | null;
  p95Capped: boolean;
}

export interface MonitoringMinute extends MonitoringLatency {
  minute: string;
  requests: number;
  serverErrors: number;
}

export interface MonitoringSnapshot extends MonitoringLatency {
  observability?: {
    project: string;
    environment: string;
    service: string;
    stale: boolean;
  };
  updatedAt: string;
  collectingSince: string;
  minutes: MonitoringWindow;
  requests: number;
  serverErrors: number;
  averageMs: number | null;
  points: MonitoringMinute[];
  slowRoutes: {
    method: string;
    route: string;
    requests: number;
    serverErrors: number;
    averageMs: number;
  }[];
  runtime: {
    cpuPercent: number | null;
    rssBytes: number;
    uptimeSeconds: number;
  };
}

export interface OperationalAlert {
  fingerprint: string;
  name: string;
  status: 'firing' | 'resolved';
  severity: 'critical' | 'warning' | 'info' | 'unknown';
  target?: string;
  startedAt: string;
  resolvedAt: string | null;
  receivedAt: string;
}

export type OperationalAlerts = { configured: false } | {
  configured: true;
  project: string;
  environment: string;
  active: number;
  items: OperationalAlert[];
};
