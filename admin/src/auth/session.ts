import type { AuthTokens, AuthenticatedUser } from '@lingdian/contracts'
import { ref } from 'vue'
import { readApiEnvelope } from './api-response'

const accessToken = ref<string>()
let accessTokenExpiresAt = 0
const currentUser = ref<AuthenticatedUser>()
const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'
const DEVICE_STORAGE_KEY = 'lingdian-admin-device-id'
const LOGOUT_KEY = 'lingdian-admin-logout'
// null allows restoration, a session ID needs revocation, and '' confirms local sign-out.
const logoutTarget = ref(localStorage.getItem(LOGOUT_KEY))

function setLogoutTarget(target: string | null) {
  if (target === null) localStorage.removeItem(LOGOUT_KEY)
  else localStorage.setItem(LOGOUT_KEY, target)
  logoutTarget.value = target
}
let sessionVersion = 0
let refreshPromise: Promise<boolean> | undefined

function postAuth(path: string, body: object): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: authHeaders(),
    credentials: 'include',
    body: JSON.stringify(body),
  })
}

export const adminSession = {
  accessToken,
  currentUser,
  logoutTarget,

  getAccessToken() {
    if (localStorage.getItem(LOGOUT_KEY) !== null || !accessToken.value || Date.now() >= accessTokenExpiresAt) return undefined
    return accessToken.value
  },

  getSessionVersion(): number {
    return sessionVersion
  },

  acceptLogin(tokens: AuthTokens) {
    installTokens(tokens)
    setLogoutTarget(null)
  },

  async login(username: string, password: string) {
    await withBrowserRefreshLock('lingdian-admin-refresh', async () => {
      const response = await postAuth('/auth/account/login', { username, password, audience: 'admin-api' })
      this.acceptLogin(await readApiEnvelope<AuthTokens>(response))
    })
  },

  async refresh(): Promise<boolean> {
    if (logoutTarget.value !== null) return false
    if (refreshPromise) return refreshPromise
    const version = sessionVersion
    refreshPromise = withBrowserRefreshLock('lingdian-admin-refresh', () => refreshAdminSession(version)).finally(() => {
      refreshPromise = undefined
    })
    return refreshPromise
  },

  async ensureAccessToken(): Promise<boolean> {
    return this.getAccessToken() ? true : this.refresh()
  },

  clear() {
    sessionVersion++
    accessToken.value = undefined
    accessTokenExpiresAt = 0
    currentUser.value = undefined
  },

  async logout() {
    const target = currentUser.value?.sessionId ?? logoutTarget.value
    const token = this.getAccessToken()
    this.clear()
    setLogoutTarget(target ?? '')
    if (!target) return

    await withBrowserRefreshLock('lingdian-admin-refresh', async () => {
      if (localStorage.getItem(LOGOUT_KEY) !== target) return
      let response = token ? await postLogout(token) : undefined
      if (!response || response.status === 401) {
        // Renew only the session being revoked. Never install its bearer in the UI.
        const renewal = await postAuth('/auth/refresh', { audience: 'admin-api', sessionId: target })
        if (renewal.status !== 401) {
          const tokens = await readApiEnvelope<AuthTokens>(renewal)
          if (tokens.user.sessionId !== target || !isAdminSession(tokens.user)) throw new Error('退出会话不匹配')
          response = await postLogout(tokens.access_token)
          if (!response.ok) throw new Error('服务端退出失败')
        }
      } else if (!response.ok) {
        throw new Error('服务端退出失败')
      }
      if (localStorage.getItem(LOGOUT_KEY) === target) setLogoutTarget('')
    })
  },
}

window.addEventListener('storage', event => {
  if (event.key !== LOGOUT_KEY) return
  const target = localStorage.getItem(LOGOUT_KEY)
  if (target === logoutTarget.value) return
  logoutTarget.value = target
  adminSession.clear()
})

function installTokens(tokens: AuthTokens) {
  if (!isAdminSession(tokens.user)) {
    adminSession.clear()
    throw new Error('管理员会话无效')
  }
  if (currentUser.value?.sessionId !== tokens.user.sessionId || currentUser.value?.userId !== tokens.user.userId) sessionVersion++
  accessToken.value = tokens.access_token
  accessTokenExpiresAt = Date.now() + tokens.expires_in * 1000
  currentUser.value = tokens.user
}

function postLogout(token: string): Promise<Response> {
  return fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceId() },
    credentials: 'include',
  })
}

function isAdminSession(user: AuthenticatedUser): boolean {
  return user.audience === 'admin-api' && user.roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN')
}

async function refreshAdminSession(version: number): Promise<boolean> {
  if (version !== sessionVersion || localStorage.getItem(LOGOUT_KEY) !== null) return false
  const previous = currentUser.value
  try {
    const response = await postAuth('/auth/refresh', { audience: 'admin-api', sessionId: previous?.sessionId })
    const tokens = await readApiEnvelope<AuthTokens>(response)
    if (version !== sessionVersion || localStorage.getItem(LOGOUT_KEY) !== null) return false
    if (previous && (previous.sessionId !== tokens.user.sessionId || previous.userId !== tokens.user.userId)) {
      adminSession.clear()
      return false
    }
    installTokens(tokens)
    return true
  } catch {
    if (version === sessionVersion) adminSession.clear()
    return false
  }
}

function authHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json', 'X-Device-Id': deviceId() }
}

function deviceId(): string {
  const existing = localStorage.getItem(DEVICE_STORAGE_KEY)
  if (existing) return existing
  const created = globalThis.crypto?.randomUUID?.() ?? `admin-${Date.now()}-${Math.random().toString(16).slice(2)}`
  localStorage.setItem(DEVICE_STORAGE_KEY, created)
  return created
}


function withBrowserRefreshLock<T>(name: string, operation: () => Promise<T>): Promise<T> {
  return navigator.locks?.request
    ? navigator.locks.request(name, operation) as unknown as Promise<T>
    : operation()
}
