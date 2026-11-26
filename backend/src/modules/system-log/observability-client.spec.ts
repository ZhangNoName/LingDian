import { strict as assert } from 'node:assert';
import { ConfigService } from '@nestjs/config';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ObservabilityClient } from './observability-client';
import { SystemLogService } from './system-log.service';
import { MetricsService } from '../metrics/metrics.service';

test('forwards persisted errors to the independent service and reads its scoped groups', async (t) => {
  const { createObservabilityServer, parseKeys } = require('../../../../services/observability/src/server.mjs');
  const { openEventStore } = require('../../../../services/observability/src/store.mjs');
  const write = 'w'.repeat(43);
  const read = 'r'.repeat(43);
  const alertKey = 'a'.repeat(43);
  const keys = parseKeys(JSON.stringify([
    { token: write, project: 'lingdian', environment: 'preview', access: 'write' },
    { token: read, project: 'lingdian', environment: 'preview', access: 'read' },
    { token: alertKey, project: 'lingdian', environment: 'preview', access: 'alert' },
  ]));
  const server = createObservabilityServer({ store: openEventStore(':memory:'), keys });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(resolve)));

  const client = new ObservabilityClient(new ConfigService({
    OBSERVABILITY_SERVICE_URL: `http://127.0.0.1:${server.address().port}`,
    OBSERVABILITY_WRITE_TOKEN: write,
    OBSERVABILITY_READ_TOKEN: read,
    OBSERVABILITY_RELEASE: 'preview-build',
  }));
  let persisted: unknown;
  const logs = new SystemLogService({ systemLog: {
    create({ data }: { data: object }) { persisted = data; return { id: 'event-1', ...data }; },
    deleteMany: async () => undefined,
  } } as never, client);
  await logs.record({
    source: 'SERVER',
    level: 'ERROR',
    event: 'HTTP_REQUEST_FAILED',
    message: 'Private local message',
    userId: 'private-local-user',
    ip: '127.1.1.1',
    path: '/api/orders/:id',
    method: 'POST',
    statusCode: 503,
    requestId: 'request-1',
    details: { errorType: 'ServiceUnavailableException', userAgent: 'private-client-value' },
  });
  assert.ok(persisted);

  let groups = await client.groups();
  for (let attempt = 0; attempt < 30 && groups.configured && !groups.items.length; attempt += 1) {
    await wait(20);
    groups = await client.groups();
  }
  assert.ok(groups.configured);
  assert.equal(groups.project, 'lingdian');
  assert.equal(groups.items.length, 1);
  const { latest } = groups.items[0];
  assert.equal(latest.requestId, 'request-1');
  assert.equal(latest.release, 'preview-build');
  assert.equal(latest.errorType, 'ServiceUnavailableException');
  assert.equal(latest.route, '/api/orders/:id');
  assert.doesNotMatch(JSON.stringify(latest), /private/i);

  const metrics = new MetricsService();
  t.after(() => metrics.onModuleDestroy());
  metrics.observeHttpRequest({ method: 'GET', route: '/api/menu/current', statusCode: '200' }, 0.05);
  await client.publishMetrics([metrics.monitoring(15), metrics.monitoring(60)]);
  const snapshot = await client.monitoring(60);
  assert.equal(snapshot?.requests, 1);
  assert.equal(snapshot?.observability?.environment, 'preview');
  assert.equal(snapshot?.observability?.stale, false);

  const response = await fetch(`http://127.0.0.1:${server.address().port}/v1/alertmanager`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${alertKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ alerts: [{ status: 'firing', fingerprint:'probe', labels: { alertname:'ApiDown' }, startsAt: new Date().toISOString() }] }),
  });
  assert.equal(response.status, 200);
  const alerts = await client.alerts();
  assert.ok(alerts.configured);
  assert.equal(alerts.active, 1);
});
