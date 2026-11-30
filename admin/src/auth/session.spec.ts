import type { AuthenticatedUser } from '@lingdian/contracts'
import { afterEach, expect, it, vi } from 'vitest'
import { canManageMerchants } from './access'
import { adminRequest } from './api-client'
import { adminSession } from './session'

afterEach(() => {
  adminSession.clear()
  vi.unstubAllGlobals()
})

it('logs a super administrator in using admin-api', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    msg: 'success',
    data: {
      access_token: 'admin-access-token',
      expires_in: 900,
      user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['SUPER_ADMIN'] },
    },
  }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)

  await adminSession.login('admin', 'long-password-123')

  expect(fetchMock).toHaveBeenCalledWith('/api/auth/account/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': expect.any(String) },
    credentials: 'include',
    body: JSON.stringify({ username: 'admin', password: 'long-password-123', audience: 'admin-api' }),
  })
  expect(adminSession.getAccessToken()).toBe('admin-access-token')
})

it('reports an unavailable API instead of exposing a JSON parser error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502, statusText: 'Bad Gateway' })))

  await expect(adminSession.login('admin', 'long-password-123'))
    .rejects.toThrow('后端服务暂时不可用，请确认 API 已在 9000 端口启动')
})

it('uses the HttpOnly refresh cookie without persisting the access token', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    msg: 'success',
    data: {
      access_token: 'refreshed-admin-token',
      expires_in: 900,
      user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] },
    },
  }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(adminSession.refresh()).resolves.toBe(true)

  expect(fetchMock).toHaveBeenCalledWith('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': expect.any(String) },
    credentials: 'include',
    body: JSON.stringify({ audience: 'admin-api' }),
  })
  expect(localStorage.getItem('access_token')).toBeNull()
})

it('shares one refresh request across concurrent callers', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    msg: 'success',
    data: {
      access_token: 'shared-admin-token',
      expires_in: 900,
      user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] },
    },
  }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(Promise.all([adminSession.refresh(), adminSession.refresh()])).resolves.toEqual([true, true])
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('retries a protected request once after a 401 using the refresh cookie', async () => {
  adminSession.acceptLogin({
    access_token: 'expired-token', expires_in: 900,
    user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['SUPER_ADMIN'] },
  })
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 401, msg: 'token expired', data: null }), { status: 401 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      code: 0, msg: 'success', data: {
        access_token: 'fresh-token', expires_in: 900,
        user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['SUPER_ADMIN'] },
      },
    }), { status: 201 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, msg: 'success', data: { id: 'merchant-1' } }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(adminRequest<{ id: string }>('/admin/merchants')).resolves.toEqual({ id: 'merchant-1' })

  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('Authorization')).toBe('Bearer fresh-token')
})

it('clears the session after refresh fails instead of retrying a 401 loop', async () => {
  adminSession.acceptLogin({
    access_token: 'expired-token', expires_in: 900,
    user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['SUPER_ADMIN'] },
  })
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 401, msg: 'token expired', data: null }), { status: 401 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 401, msg: 'refresh expired', data: null }), { status: 401 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(adminRequest('/admin/merchants')).rejects.toThrow('请先登录')

  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(adminSession.getAccessToken()).toBeUndefined()
})

it('allows merchant management only for a super administrator', () => {
  expect(canManageMerchants(['SUPER_ADMIN', 'ADMIN'])).toBe(true)
  expect(canManageMerchants(['ADMIN'])).toBe(false)
})

it('rejects a non-admin audience instead of trusting the response payload', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    msg: 'success',
    data: {
      access_token: 'merchant-token',
      expires_in: 900,
      user: { userId: 'merchant-1', sessionId: 'session-1', audience: 'merchant-api', roles: ['MERCHANT'] },
    },
  }), { status: 201 })))

  await expect(adminSession.login('merchant', 'long-password-123')).rejects.toThrow('管理员会话无效')
  expect(adminSession.getAccessToken()).toBeUndefined()
})

it('refreshes an expired access token before signing out so the refresh cookie is cleared', async () => {
  adminSession.acceptLogin({
    access_token: 'expired-token',
    expires_in: 0,
    user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] },
  })
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({
      code: 0,
      msg: 'success',
      data: {
        access_token: 'fresh-token',
        expires_in: 900,
        user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] },
      },
    }), { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)

  await adminSession.logout()

  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/refresh')
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/auth/logout')
  expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe('Bearer fresh-token')
  expect(adminSession.getAccessToken()).toBeUndefined()
})

it('reports a server logout failure but still clears the local session', async () => {
  adminSession.acceptLogin({
    access_token: 'logout-token',
    expires_in: 900,
    user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] },
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))

  await expect(adminSession.logout()).rejects.toThrow('服务端退出失败')
  expect(adminSession.getAccessToken()).toBeUndefined()
  const fetchMock = vi.mocked(fetch)
  await expect(adminSession.ensureAccessToken()).resolves.toBe(false)
  expect(fetchMock).toHaveBeenCalledTimes(1)

  vi.resetModules()
  const { adminSession: reopened } = await import('./session')
  await expect(reopened.ensureAccessToken()).resolves.toBe(false)
  expect(reopened.logoutTarget.value).toBe('session-1')
  const tokens = { access_token: 'logout-only', expires_in: 900,
    user: { userId: 'admin-1', sessionId: 'session-1', audience: 'admin-api', roles: ['ADMIN'] } }
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: tokens })))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  await reopened.logout()
  expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ audience: 'admin-api', sessionId: 'session-1' })
  expect(reopened.currentUser.value).toBeUndefined()
  expect(reopened.logoutTarget.value).toBe('')
  await expect(reopened.ensureAccessToken()).resolves.toBe(false)
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: tokens })))
  await reopened.login('admin', 'explicit-password')
  expect(reopened.logoutTarget.value).toBeNull()
  expect(reopened.getAccessToken()).toBe('logout-only')
})

it('rejects a different session during refresh before sending a pending write', async () => {
  const user: AuthenticatedUser = { userId: 'admin-1', sessionId: 'original', audience: 'admin-api', roles: ['ADMIN'] }
  adminSession.acceptLogin({ access_token: 'expired', expires_in: 0, user })
  const tokens = { access_token: 'replacement', expires_in: 900, user: { ...user, sessionId: 'replacement' } }
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: tokens, msg: 'ok' })))
  vi.stubGlobal('fetch', fetchMock)

  await expect(adminRequest('/admin/merchants', { method: 'POST' })).rejects.toThrow('请先登录')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ audience: 'admin-api', sessionId: 'original' })
  await expect(adminRequest('/admin/merchants', { method: 'POST' })).rejects.toThrow('请先登录')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(adminSession.getAccessToken()).toBeUndefined()
})

it('preserves a newer login when a previous refresh finishes late', async () => {
  const user: AuthenticatedUser = { userId: 'admin-1', sessionId: 'first', audience: 'admin-api', roles: ['ADMIN'] }
  const tokens = { access_token: 'old', expires_in: 900, user }
  adminSession.acceptLogin(tokens)
  let finish!: (response: Response) => void
  const fetchMock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetchMock)

  const pending = adminSession.refresh()
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
  adminSession.acceptLogin({ ...tokens, access_token: 'current', user: { ...user, sessionId: 'second' } })
  finish(new Response(JSON.stringify({ code: 0, msg: 'ok', data: tokens })))

  await expect(pending).resolves.toBe(false)
  expect(adminSession.getAccessToken()).toBe('current')
})
