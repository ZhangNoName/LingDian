import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PerformanceWindow } from './performance-window';

const minute = 60_000;
const start = Date.UTC(2026, 10, 26, 6);
const catalog = { method: 'GET', route: '/api/menu/current', statusCode: '200' };
const order = { method: 'POST', route: '/api/orders', statusCode: '503' };

test('aggregates completed API requests, uses weighted route means, and excludes probes and monitor polling', () => {
  const window = new PerformanceWindow(start);
  window.observe(catalog, 0.020, start + minute);
  window.observe(catalog, 0.040, start + minute);
  window.observe(catalog, 0.060, start + 2 * minute);
  window.observe(order, 0.400, start + minute);
  for (const route of ['/api/health/ready', '/api/health', '/api/admin/monitoring', '/api/metrics', 'unmatched', '/docs']) {
    window.observe({ ...order, route }, 2, start + minute);
  }
  const snapshot = window.summarize(15, start + 2 * minute);
  assert.deepEqual(snapshot.points.map(({ requests, serverErrors }) => [requests, serverErrors]), [[0, 0], [3, 1], [1, 0]]);
  assert.deepEqual(snapshot.slowRoutes, [
    { method: 'POST', route: '/api/orders', requests: 1, serverErrors: 1, averageMs: 400 },
    { method: 'GET', route: '/api/menu/current', requests: 3, serverErrors: 0, averageMs: 40 },
  ]);
  assert.equal(snapshot.requests, 4);
  assert.equal(snapshot.serverErrors, 1);
  assert.equal(snapshot.averageMs, 130);
  assert.equal(snapshot.p95Ms, 450);
  assert.equal(snapshot.points[0].p95Ms, null);
});

test('retains up to 60 minutes and marks percentile values beyond the histogram limit', () => {
  const window = new PerformanceWindow(start);
  window.observe(catalog, 0.05, start);
  window.observe(order, 20, start + 60 * minute);
  const snapshot = window.summarize(60, start + 60 * minute);
  assert.equal(snapshot.points.length, 60);
  assert.equal(snapshot.requests, 1);
  assert.equal(snapshot.p95Ms, 10_000);
  assert.equal(snapshot.p95Capped, true);
  assert.equal(snapshot.points[59].p95Capped, true);
  const expired = window.summarize(15, start + 75 * minute);
  assert.equal(expired.requests, 0);
  assert.equal(expired.averageMs, null);
  assert.deepEqual(expired.slowRoutes, []);
});
