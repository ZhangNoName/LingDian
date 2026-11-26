import type { MonitoringSnapshot, MonitoringWindow } from '@lingdian/contracts'
import { adminRequest } from '../auth/api-client'

export function loadMonitoring(minutes: MonitoringWindow, signal: AbortSignal) {
  return adminRequest<MonitoringSnapshot>(`/admin/monitoring?minutes=${minutes}`, { signal })
}
