export interface OperationalErrorGroup {
  groupId: string;
  occurrences: number;
  firstSeen: string;
  lastSeen: string;
  latest: {
    service: string;
    source: string;
    event: string;
    level: 'WARN' | 'ERROR' | 'FATAL';
    errorType?: string;
    route?: string;
    method?: string;
    statusCode?: number;
    requestId?: string;
    release?: string;
  };
}

export type OperationalErrorGroups = { configured: false } | {
  configured: true;
  project: string;
  environment: string;
  items: OperationalErrorGroup[];
};
