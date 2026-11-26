import { isCode } from './events.mjs'

function timestamp(value) {
  return typeof value === 'string' && value.length <= 40
    && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function measurement(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)
}

function traffic(value) {
  return value && count(value.requests) && count(value.serverErrors) && value.serverErrors <= value.requests
}

function latency(value) {
  return measurement(value.p95Ms) && typeof value.p95Capped === 'boolean' && (!value.p95Capped || value.p95Ms !== null)
}

export function parseMetricSnapshots(body, now) {
  if (!isCode(body?.service) || !Array.isArray(body.snapshots) || body.snapshots.length < 1 || body.snapshots.length > 2) return null
  const snapshots = body.snapshots.map((value) => parseSnapshot(value, now))
  if (snapshots.some((value) => !value) || new Set(snapshots.map((value) => value.minutes)).size !== snapshots.length) return null
  return { service: body.service, snapshots }
}

function parseSnapshot(value, now) {
  if (!traffic(value) || !latency(value)) return null
  const { minutes, updatedAt, collectingSince, requests, serverErrors, p95Ms, p95Capped, averageMs, points, slowRoutes, runtime } = value
  const updated = timestamp(updatedAt)
  const started = timestamp(collectingSince)
  if (![15, 60].includes(minutes) || !Number.isFinite(updated) || !Number.isFinite(started)
    || updated > now + 120_000 || updated < now - 3_600_000 || started > updated
    || !measurement(averageMs) || !Array.isArray(points) || !points.length || points.length > minutes
    || !Array.isArray(slowRoutes) || slowRoutes.length > 10
    || !runtime || !measurement(runtime.cpuPercent) || !count(runtime.rssBytes) || !count(runtime.uptimeSeconds)) return null

  const latestMinute = Math.floor(updated / 60_000) * 60_000
  const cleanPoints = []
  for (const [index, point] of points.entries()) {
    if (!traffic(point) || !latency(point)
      || timestamp(point.minute) !== latestMinute - (points.length - 1 - index) * 60_000) return null
    cleanPoints.push({ minute: point.minute, requests: point.requests, serverErrors: point.serverErrors, p95Ms: point.p95Ms, p95Capped: point.p95Capped })
  }
  if (cleanPoints.reduce((sum, point) => sum + point.requests, 0) !== requests
    || cleanPoints.reduce((sum, point) => sum + point.serverErrors, 0) !== serverErrors) return null

  const routes = []
  for (const item of slowRoutes) {
    if (!traffic(item) || typeof item.route !== 'string' || !/^\/[A-Za-z0-9._:/{}-]{0,255}$/.test(item.route)
      || typeof item.method !== 'string' || !/^[A-Z]{1,16}$/.test(item.method)
      || item.averageMs === null || !measurement(item.averageMs)) return null
    routes.push({ route: item.route, method: item.method, requests: item.requests, serverErrors: item.serverErrors, averageMs: item.averageMs })
  }
  return {
    updatedAt: new Date(updated).toISOString(), collectingSince: new Date(started).toISOString(), minutes, requests, serverErrors, p95Ms, p95Capped,
    averageMs, points: cleanPoints, slowRoutes: routes,
    runtime: { cpuPercent: runtime.cpuPercent, rssBytes: runtime.rssBytes, uptimeSeconds: runtime.uptimeSeconds },
  }
}

export function parseAlertBatch(body, now) {
  if (!Array.isArray(body?.alerts) || body.alerts.length === 0 || body.alerts.length > 100) return null
  const alerts = []
  for (const item of body.alerts) {
    const status = item?.status
    const fingerprint = item?.fingerprint
    const name = item?.labels?.alertname
    const started = timestamp(item?.startsAt)
    const ended = status === 'resolved' ? timestamp(item.endsAt) : null
    if (!isCode(fingerprint) || !isCode(name) || !['firing', 'resolved'].includes(status)
      || !Number.isFinite(started) || started < 0 || started > now + 120_000
      || (ended !== null && (!Number.isFinite(ended) || ended < started || ended > now + 120_000))) return null
    const severity = item.labels.severity
    const target = item.labels.target_name ?? item.labels.job
    alerts.push({
      fingerprint, name, status,
      severity: ['critical', 'warning', 'info'].includes(severity) ? severity : 'unknown',
      target: isCode(target) ? target : undefined,
      startedAt: new Date(started).toISOString(),
      resolvedAt: ended === null ? null : new Date(ended).toISOString(),
    })
  }
  return alerts
}
