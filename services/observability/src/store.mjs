import { DatabaseSync } from 'node:sqlite'

export function openEventStore(path) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS events (
      sequence INTEGER PRIMARY KEY,
      scope TEXT NOT NULL,
      event_id TEXT NOT NULL,
      group_id TEXT NOT NULL,
      request_id TEXT,
      recorded_at INTEGER NOT NULL,
      payload TEXT NOT NULL,
      UNIQUE (scope, event_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS events_scope_time ON events (scope, recorded_at, sequence);
    CREATE INDEX IF NOT EXISTS events_scope_group ON events (scope, group_id, recorded_at, sequence);
    CREATE INDEX IF NOT EXISTS events_scope_request ON events (scope, request_id, recorded_at, sequence);
    CREATE INDEX IF NOT EXISTS events_time ON events (recorded_at);
    CREATE TABLE IF NOT EXISTS metric_snapshots (
      scope TEXT NOT NULL,
      service TEXT NOT NULL,
      minutes INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (scope, service, minutes)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS alerts (
      scope TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      started_at TEXT NOT NULL,
      resolved_at TEXT,
      received_at INTEGER NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (scope, fingerprint)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS alerts_scope_activity ON alerts (scope, resolved_at, received_at);
    CREATE INDEX IF NOT EXISTS alerts_expiry ON alerts (resolved_at, scope) WHERE resolved_at IS NOT NULL;
  `)

  const insert = db.prepare(`
    INSERT INTO events (scope, event_id, group_id, request_id, recorded_at, payload) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (scope, event_id) DO NOTHING
  `)
  const latest = db.prepare(`
    SELECT payload, recorded_at FROM events WHERE scope = ? AND recorded_at >= ?
      AND (? IS NULL OR group_id = ?) AND (? IS NULL OR request_id = ?)
    ORDER BY recorded_at DESC, sequence DESC LIMIT ?
  `)
  const groups = db.prepare(`
    WITH recent_groups AS (
      SELECT group_id, MIN(recorded_at) AS first_seen, MAX(recorded_at) AS last_seen, COUNT(*) AS occurrences
      FROM events WHERE scope = ? AND recorded_at >= ?
      GROUP BY group_id
      ORDER BY last_seen DESC, group_id LIMIT ?
    )
    SELECT recent_groups.*, events.payload FROM recent_groups
    JOIN events ON events.sequence = (
      SELECT sequence FROM events WHERE scope = ? AND group_id = recent_groups.group_id
      ORDER BY recorded_at DESC, sequence DESC LIMIT 1
    )
    ORDER BY last_seen DESC, group_id
  `)
  const trim = db.prepare(`
    DELETE FROM events WHERE sequence IN (SELECT sequence FROM events WHERE recorded_at < ? LIMIT 2000)
  `)
  const cutoff = db.prepare(`
    SELECT recorded_at, sequence FROM events WHERE scope = ?
    ORDER BY recorded_at DESC, sequence DESC LIMIT 1 OFFSET 49999
  `)
  const trimScope = db.prepare(`
    DELETE FROM events WHERE sequence IN (
      SELECT sequence FROM events WHERE scope = ? AND (recorded_at, sequence) < (?, ?) LIMIT 2000
    )
  `)
  const metricUpsert = db.prepare(`
    INSERT INTO metric_snapshots (scope, service, minutes, updated_at, payload) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (scope, service, minutes) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload
      WHERE excluded.updated_at >= metric_snapshots.updated_at
  `)
  const metricServices = db.prepare('SELECT DISTINCT service FROM metric_snapshots WHERE scope = ?')
  const metricSnapshot = db.prepare('SELECT payload FROM metric_snapshots WHERE scope = ? AND service = ? AND minutes = ? AND updated_at >= ?')
  const alertUpsert = db.prepare(`
    INSERT INTO alerts (scope, fingerprint, started_at, resolved_at, received_at, payload) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (scope, fingerprint) DO UPDATE SET
      started_at = excluded.started_at, resolved_at = excluded.resolved_at, received_at = excluded.received_at, payload = excluded.payload
      WHERE excluded.started_at > alerts.started_at OR (
        excluded.started_at = alerts.started_at
        AND (alerts.resolved_at IS NULL OR excluded.resolved_at >= alerts.resolved_at)
      )
  `)
  const alertTotal = db.prepare('SELECT COUNT(*) AS total FROM alerts WHERE scope = ? AND resolved_at IS NULL')
  const alertsList = db.prepare(`
    SELECT payload, received_at FROM alerts WHERE scope = ? AND (resolved_at IS NULL OR resolved_at >= ?)
    ORDER BY resolved_at IS NOT NULL, COALESCE(resolved_at, started_at) DESC, fingerprint LIMIT ?
  `)
  const trimMetrics = db.prepare('DELETE FROM metric_snapshots WHERE updated_at < ?')
  const expiredAlertScopes = db.prepare('SELECT DISTINCT scope FROM alerts WHERE resolved_at < ?')
  const trimAlerts = db.prepare(`
    DELETE FROM alerts WHERE scope = ? AND fingerprint IN (
      SELECT fingerprint FROM alerts WHERE scope = ? AND resolved_at < ? LIMIT 2000
    )
  `)

  function transaction(work) {
    db.exec('BEGIN')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    append(scope, events, now) {
      return transaction(() => {
        let accepted = 0
        for (const event of events) {
          accepted += Number(insert.run(scope, event.id, event.groupId, event.requestId ?? null, now, JSON.stringify(event)).changes)
        }
        return accepted
      })
    },
    list(scope, { since, limit, groupId = null, requestId = null }) {
      return latest.all(scope, since, groupId, groupId, requestId, requestId, limit).map((row) => ({
        ...JSON.parse(row.payload),
        recordedAt: new Date(row.recorded_at).toISOString(),
      }))
    },
    group(scope, { since, limit }) {
      return groups.all(scope, since, limit, scope).map((row) => ({
        groupId: row.group_id,
        occurrences: row.occurrences,
        firstSeen: new Date(row.first_seen).toISOString(),
        lastSeen: new Date(row.last_seen).toISOString(),
        latest: JSON.parse(row.payload),
      }))
    },
    saveMetrics(scope, { service, snapshots }) {
      return transaction(() => {
        const services = metricServices.all(scope)
        if (services.length >= 64 && !services.some((item) => item.service === service)) return false
        for (const snapshot of snapshots) {
          metricUpsert.run(scope, service, snapshot.minutes, Date.parse(snapshot.updatedAt), JSON.stringify(snapshot))
        }
        return true
      })
    },
    metrics(scope, service, minutes, since) {
      const record = metricSnapshot.get(scope, service, minutes, since)
      return record ? JSON.parse(record.payload) : null
    },
    saveAlerts(scope, alerts, now) {
      return transaction(() => {
        let updated = 0
        for (const alert of alerts) {
          updated += Number(alertUpsert.run(scope, alert.fingerprint, alert.startedAt, alert.resolvedAt, now, JSON.stringify(alert)).changes)
        }
        return updated
      })
    },
    alerts(scope, since, limit) {
      return {
        active: alertTotal.get(scope).total,
        items: alertsList.all(scope, new Date(since).toISOString(), limit).map((record) => ({
          ...JSON.parse(record.payload), receivedAt: new Date(record.received_at).toISOString(),
        })),
      }
    },
    prune(before, scopes) {
      trim.run(before)
      trimMetrics.run(before)
      const cutoffTime = new Date(before).toISOString()
      // Retention still applies after a project's credentials have been removed.
      for (const { scope } of expiredAlertScopes.all(cutoffTime)) trimAlerts.run(scope, scope, cutoffTime)
      for (const scope of scopes) {
        const oldest = cutoff.get(scope)
        if (oldest) trimScope.run(scope, oldest.recorded_at, oldest.sequence)
      }
    },
    close: () => db.close(),
  }
}
