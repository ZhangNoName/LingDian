import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createObservabilityServer, parseKeys } from '../src/server.mjs'
import { openEventStore } from '../src/store.mjs'

const keys = ['a', 'b', 'c', 'd', 'e', 'f'].map((value) => value.repeat(43))
const credentials = parseKeys(JSON.stringify([
  { token: keys[0], project: 'lingdian', environment: 'preview', access: 'write' },
  { token: keys[1], project: 'lingdian', environment: 'preview', access: 'read' },
  { token: keys[2], project: 'sun-world', environment: 'preview', access: 'write' },
  { token: keys[3], project: 'sun-world', environment: 'preview', access: 'read' },
  { token: keys[4], project: 'lingdian', environment: 'production', access: 'read' },
  { token: keys[5], project: 'lingdian', environment: 'preview', access: 'alert' },
]))
const event = { id: 'first', service: 'api', source: 'server', level: 'ERROR', event: 'API_FAILURE', requestId: 'request-1', release: 'first-build' }

async function listen(store, clock) {
  const server = createObservabilityServer({ store, keys: credentials, clock })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    request(path, token, payload) {
      return fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      })
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

test('isolates projects and environments, deduplicates writes and retains samples across restarts', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'observability-'))
  const file = join(dir, 'events.sqlite')
  let now = Date.UTC(2026, 10, 26)
  let app = await listen(openEventStore(file), () => now)
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }) })

  assert.equal((await app.request('/v1/groups')).status, 401)
  assert.equal((await app.request('/v1/groups', keys[0])).status, 403)
  assert.equal((await app.request('/v1/events', keys[1], { events: [event] })).status, 403)
  assert.equal((await app.request('/v1/events', keys[0], { events: [event, { ...event, message: 'private' }] })).status, 400)
  assert.equal((await app.request('/v1/events', keys[0], { events: [{ ...event, route: '/api/test?secret=1' }] })).status, 400)
  assert.equal((await app.request('/v1/groups?project=sun-world', keys[1])).status, 400)

  assert.deepEqual(await (await app.request('/v1/events', keys[0], { events: [event, event] })).json(), { inserted: 1, duplicates: 1 })
  now += 60_000
  assert.deepEqual(await (await app.request('/v1/events', keys[0], {
    events: [{ ...event, id: 'second', requestId: 'request-2', release: 'second-build' }],
  })).json(), { inserted: 1, duplicates: 0 })
  assert.equal((await app.request('/v1/events', keys[2], { events: [{ ...event, service: 'blog-api' }] })).status, 200)
  const other = await (await app.request('/v1/events?requestId=request-1', keys[3])).json()
  assert.equal(other.project, 'sun-world')
  assert.deepEqual(other.items.map((row) => row.service), ['blog-api'])
  assert.deepEqual((await (await app.request('/v1/groups', keys[4])).json()).items, [])

  await app.close()
  app = await listen(openEventStore(file), () => now)
  const group = await (await app.request('/v1/groups', keys[1])).json()
  assert.equal(group.items.length, 1)
  assert.equal(group.items[0].occurrences, 2)
  assert.equal(group.items[0].latest.release, 'second-build')
  const events = await (await app.request(`/v1/events?groupId=${group.items[0].groupId}&requestId=request-1`, keys[1])).json()
  assert.deepEqual(events.items.map((row) => row.id), ['first'])

  now += 31 * 86_400_000
  assert.deepEqual((await (await app.request('/v1/events?sinceHours=720', keys[1])).json()).items, [])
})

test('rejects a repeated token without putting it in the error', () => {
  assert.throws(() => parseKeys(JSON.stringify([
    { token: keys[0], project: 'a', environment: 'production', access: 'read' },
    { token: keys[0], project: 'b', environment: 'production', access: 'write' },
  ])), { message: 'Each observability key must use a distinct token' })
})

test('expired resolutions are pruned even after a project has removed its credentials', (t) => {
  const store = openEventStore(':memory:')
  t.after(() => store.close())
  const now = Date.UTC(2026, 10, 26)
  const active = { fingerprint: 'upstream', status: 'firing', startedAt: new Date(now).toISOString(), resolvedAt: null }
  const resolved = { ...active, fingerprint: 'resolved', status: 'resolved', resolvedAt: new Date(now + 1000).toISOString() }
  store.saveAlerts('retired', [active, resolved], now + 1000)
  store.prune(now + 2000, [])
  assert.deepEqual(store.alerts('retired', 0, 10).items.map(item => item.fingerprint), ['upstream'])
})

test('serves the last accepted metric window and scoped alert state after restart', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'observability-operations-'))
  const file = join(dir, 'events.sqlite')
  const start = Date.UTC(2026, 10, 26, 6)
  let now = start + 10_000
  let app = await listen(openEventStore(file), () => now)
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }) })
  const iso = (value) => new Date(value).toISOString()
  const metric = (time, minutes, requests) => ({
    minutes, updatedAt: iso(time), collectingSince: iso(start), requests, serverErrors: 1, averageMs: 17, p95Ms: 31, p95Capped: false,
    points: [{ minute: iso(start), requests, serverErrors: 1, p95Ms: 31, p95Capped: false }],
    slowRoutes: [{ method: 'GET', route: '/api/menu/:id', requests, serverErrors: 1, averageMs: 17 }],
    runtime: { cpuPercent: null, rssBytes: 1024, uptimeSeconds: 1 },
  })
  const postMetrics = (snapshots) => app.request('/v1/metrics', keys[0], { service: 'api', snapshots })
  assert.equal((await postMetrics([metric(now, 15, 30), metric(now, 60, 30)])).status, 200)
  assert.equal((await postMetrics([metric(now - 1_000, 15, 20)])).status, 200)
  assert.equal((await postMetrics([{ ...metric(now, 15, 30), requests: 31 }])).status, 400)
  const metricPath = '/v1/metrics?service=api&minutes=15'
  assert.equal((await (await app.request(metricPath, keys[3])).json()).snapshot, null)
  assert.equal((await (await app.request(metricPath, keys[1])).json()).snapshot.requests, 30)

  const alert = (status, began = start, ended = now) => ({
    version: '4',
    alerts: [{
      fingerprint: 'alert-1', status, startsAt: iso(began), endsAt: iso(ended),
      labels: { alertname: 'ApiDown', severity: 'critical', job: 'api', credential: 'unused' },
      annotations: { message: 'private-annotation' },
    }],
  })
  const alerts = async () => (await app.request('/v1/alerts', keys[1])).json()
  const send = (status, began, ended) => app.request('/v1/alertmanager', keys[5], alert(status, began, ended))
  assert.equal((await app.request('/v1/alertmanager', keys[0], alert('firing'))).status, 403)
  assert.equal((await send('firing')).status, 200)
  assert.equal((await alerts()).active, 1)
  assert.equal((await send('resolved')).status, 200)
  assert.equal((await send('firing')).status, 200)
  assert.equal((await alerts()).active, 0)

  await app.close()
  now += 50_000
  app = await listen(openEventStore(file), () => now)
  const saved = await (await app.request(metricPath, keys[1])).json()
  assert.equal(saved.stale, true)
  assert.equal(saved.snapshot.requests, 30)
  assert.equal((await alerts()).items[0].status, 'resolved')
  assert.doesNotMatch(JSON.stringify(await alerts()), /private-annotation|credential/)
  assert.deepEqual((await (await app.request('/v1/alerts', keys[3])).json()).items, [])
  assert.equal((await send('firing', now)).status, 200)
  assert.equal((await send('resolved', start, start + 8_000)).status, 200)
  assert.equal((await alerts()).items[0].status, 'firing')
})
