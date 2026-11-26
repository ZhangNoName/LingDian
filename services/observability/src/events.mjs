import { createHash } from 'node:crypto'

export const codePattern = /^[A-Za-z0-9._:-]{1,64}$/
const routePattern = /^\/[A-Za-z0-9._:/{}-]{0,159}$/
const eventFields = new Set(['id', 'service', 'source', 'level', 'event', 'errorType', 'route', 'method', 'statusCode', 'requestId', 'release'])
const levels = ['WARN', 'ERROR', 'FATAL']

export function parseEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((field) => !eventFields.has(field))) return null
  const { id, service, source, level, event, errorType, route, method, statusCode, requestId, release } = input
  if (![id, service, source, event].every(isCode) || !levels.includes(level)) return null
  if (![errorType, requestId, release].every((field) => field === undefined || isCode(field))) return null
  if (route !== undefined && (typeof route !== 'string' || !routePattern.test(route))) return null
  if (method !== undefined && (typeof method !== 'string' || !/^[A-Z]{1,16}$/.test(method))) return null
  if (statusCode !== undefined && (!Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599)) return null

  const group = JSON.stringify([service, source, event, errorType, method, route, statusCode])
  const groupId = createHash('sha256').update(group).digest('hex').slice(0, 32)
  return { id, groupId, service, source, level, event, errorType, route, method, statusCode, requestId, release }
}

export function isCode(input) {
  return typeof input === 'string' && codePattern.test(input)
}
