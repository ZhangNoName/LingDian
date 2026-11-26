import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createObservabilityServer, parseKeys } from './server.mjs'
import { openEventStore } from './store.mjs'

const keys = parseKeys(process.env.OBSERVABILITY_KEYS)
const host = process.env.OBSERVABILITY_HOST ?? '127.0.0.1'
const port = Number(process.env.OBSERVABILITY_PORT ?? 9098)
const days = Number(process.env.OBSERVABILITY_RETENTION_DAYS ?? 30)
const file = process.env.OBSERVABILITY_DB ?? 'data/events.sqlite'
if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(days) || days < 1 || days > 30) {
  throw Error('Invalid observability port or retention days')
}

process.umask(0o077)
mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
const server = createObservabilityServer({ keys, retentionDays: days, store: openEventStore(file) })
server.listen(port, host, () => console.log(`Observability service listening on ${host}:${port}`))
process.once('SIGTERM', () => server.close())
process.once('SIGINT', () => server.close())
