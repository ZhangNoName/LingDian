import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { isCode, parseEvent } from './events.mjs'
import { parseAlertBatch, parseMetricSnapshots } from './operations.mjs'

const dayMs = 86_400_000
const collectPaths = { '/v1/events': 'write', '/v1/metrics': 'write', '/v1/alertmanager': 'alert' }
const readPaths = new Set(['/v1/events', '/v1/groups', '/v1/metrics', '/v1/alerts'])

export function parseKeys(configured) {
  let entries
  try { entries = JSON.parse(configured ?? '[]') } catch { throw Error('Invalid OBSERVABILITY_KEYS JSON') }
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 500) throw Error('Configure OBSERVABILITY_KEYS')
  const keys = new Map()
  for (const entry of entries) {
    const { token, project, environment, access } = entry ?? {}
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)
      || !isCode(project) || !isCode(environment) || !['write', 'read', 'alert'].includes(access)) {
      throw Error('Invalid OBSERVABILITY_KEYS entry')
    }
    const hash = hashToken(token)
    if (keys.has(hash)) throw Error('Each observability key must use a distinct token')
    keys.set(hash, { project, environment, scope: JSON.stringify([project, environment]), access })
  }
  return keys
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  response.end(JSON.stringify(data))
}

async function readJson(request, maxBodyBytes) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) return { status: 415 }
  const chunks = []
  let bytes = 0
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length
      if (bytes > maxBodyBytes) {
        request.resume()
        return { status: 413 }
      }
      chunks.push(chunk)
    }
    return { status: 200, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  } catch {
    return { status: 400 }
  }
}

function parseFilters(params, now, days, path) {
  const filters = Object.fromEntries(params)
  const allowed = path === '/v1/events' ? ['sinceHours', 'limit', 'groupId', 'requestId'] : ['sinceHours', 'limit']
  if (params.size !== Object.keys(filters).length || Object.keys(filters).some((key) => !allowed.includes(key))) return null
  const { sinceHours = '24', limit = '30', groupId, requestId } = filters
  if (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > 100
    || !/^\d{1,3}$/.test(sinceHours) || Number(sinceHours) < 1 || Number(sinceHours) > days * 24
    || (groupId !== undefined && !/^[a-f0-9]{32}$/.test(groupId))
    || (requestId !== undefined && !isCode(requestId))) return null
  return { since: now - Number(sinceHours) * 3_600_000, limit: Number(limit), groupId, requestId }
}

export function createObservabilityServer({ store, keys, retentionDays = 30, clock = Date.now }) {
  const limits = new Map()
  const scopes = [...new Set([...keys.values()].map(({ scope }) => scope))]
  const take = (key, windowSize, count, now) => {
    const minute = Math.floor(now / 60_000)
    const current = limits.get(key)
    const remaining = current?.minute === minute ? current.remaining : windowSize
    if (remaining < count) return false
    limits.set(key, { minute, remaining: remaining - count })
    return true
  }
  const prune = () => {
    try { store.prune(clock() - retentionDays * dayMs, scopes) } catch { console.error('Observability retention cleanup failed') }
  }
  prune()
  const timer = setInterval(prune, 60_000).unref()
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, async (request, response) => {
    try {
      const url = new URL(request.url, 'http://observability.internal')
      const path = url.pathname
      if (path === '/health' && request.method === 'GET') return json(response, 200, { status: 'ok' })
      const write = request.method === 'POST' && Object.hasOwn(collectPaths, path)
      const read = request.method === 'GET' && readPaths.has(path)
      if (!write && !read) return json(response, 404, { error: 'not_found' })
      const bearer = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/i)
      const key = bearer && keys.get(hashToken(bearer[1]))
      if (!key) return json(response, 401, { error: 'unauthorized' })
      if (key.access !== (write ? collectPaths[path] : 'read')) return json(response, 403, { error: 'forbidden' })

      const now = clock()
      const limitKey = `${key.scope}:${write ? path : 'read'}`
      const windowLimit = read ? 120 : path === '/v1/events' ? 300 : 60
      if (!take(limitKey, windowLimit, 1, now)) return json(response, 429, { error: 'rate_limit' })

      if (read) {
        const scope = { project: key.project, environment: key.environment }
        if (path === '/v1/metrics') {
          const { service, minutes } = Object.fromEntries(url.searchParams)
          if (url.searchParams.size !== 2 || !isCode(service) || !['15', '60'].includes(minutes)) {
            return json(response, 400, { error: 'invalid_filters' })
          }
          const snapshot = store.metrics(key.scope, service, Number(minutes), now - retentionDays * dayMs)
          return json(response, 200, { ...scope, service, snapshot, stale: snapshot ? now - Date.parse(snapshot.updatedAt) > 45_000 : null })
        }
        const filters = parseFilters(url.searchParams, now, retentionDays, path)
        if (!filters) return json(response, 400, { error: 'invalid_filters' })
        if (path === '/v1/alerts') return json(response, 200, { ...scope, ...store.alerts(key.scope, filters.since, filters.limit) })
        const items = path === '/v1/groups' ? store.group(key.scope, filters) : store.list(key.scope, filters)
        return json(response, 200, { ...scope, items })
      }

      if (url.search) return json(response, 400, { error: 'invalid_filters' })
      const { status, body } = await readJson(request, path === '/v1/alertmanager' ? 128_000 : 24_576)
      if (status !== 200) return json(response, status, { error: 'invalid_body' })
      const receivedAt = clock()
      if (path === '/v1/metrics') {
        const batch = parseMetricSnapshots(body, receivedAt)
        if (!batch) return json(response, 400, { error: 'invalid_metrics' })
        if (!store.saveMetrics(key.scope, batch)) return json(response, 409, { error: 'service_limit' })
        return json(response, 200, { accepted: true })
      }
      if (path === '/v1/alertmanager') {
        const alerts = parseAlertBatch(body, receivedAt)
        if (!alerts) return json(response, 400, { error: 'invalid_alerts' })
        return json(response, 200, { updated: store.saveAlerts(key.scope, alerts, receivedAt) })
      }
      if (!Array.isArray(body?.events) || Object.keys(body).length !== 1
        || body.events.length === 0 || body.events.length > 25) return json(response, 400, { error: 'invalid_batch' })
      const events = body.events.map(parseEvent)
      if (events.some((event) => !event)) return json(response, 400, { error: 'invalid_event' })
      if (!take(limitKey, 300, events.length - 1, receivedAt)) return json(response, 429, { error: 'rate_limit' })
      const inserted = store.append(key.scope, events, receivedAt)
      return json(response, 200, { inserted, duplicates: events.length - inserted })
    } catch {
      console.error('Observability request failed')
      if (!response.headersSent) json(response, 500, { error: 'internal_error' })
      else response.end()
    }
  })
  server.once('close', () => { clearInterval(timer); store.close() })
  return server
}
