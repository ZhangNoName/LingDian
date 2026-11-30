import { adminSession } from './session'
import { readApiEnvelope } from './api-response'
import { reportAdminHttpFailure } from '../logging/reporter'

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

export async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!adminSession.currentUser.value) throw new Error('请先登录')
  const version = adminSession.getSessionVersion()
  let token = adminSession.getAccessToken()
  if (!token && await adminSession.ensureAccessToken()) token = adminSession.getAccessToken()
  if (!token || version !== adminSession.getSessionVersion()) throw new Error('请先登录')

  const headers = new Headers(init.headers)
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  headers.set('Authorization', `Bearer ${token}`)

  const send = () => fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  })

  let response = await send()
  if (response.status === 401) {
    if (version !== adminSession.getSessionVersion() || !(await adminSession.refresh())) throw new Error('请先登录')
    const refreshed = adminSession.getAccessToken()
    if (!refreshed || version !== adminSession.getSessionVersion()) throw new Error('请先登录')
    headers.set('Authorization', `Bearer ${refreshed}`)
    response = await send()
  }

  const route = path.split('?', 1)[0] ?? ''
  if (!/^\/admin\/(monitoring|error-events|alerts|system-logs)(?:\/|$)/.test(route)) {
    reportAdminHttpFailure(response)
  }

  return readApiEnvelope<T>(response)
}
