import { describe, expect, it, vi } from 'vitest'
import { merchantSession } from '@/auth/session'
import { router } from './index'

describe('merchant router', () => {
  it('registers only implemented business modules by default', () => {
    expect(router.hasRoute('dashboard')).toBe(true)
    expect(router.resolve('/pos').meta.public).toBeFalsy()
    expect(router.resolve('/pos/display').meta.public).toBe(true)
    expect(router.resolve('/pos/display').matched).toHaveLength(1)
    expect(router.hasRoute('stores')).toBe(true)
    expect(router.hasRoute('products')).toBe(true)
    expect(router.hasRoute('orders')).toBe(true)
    expect(router.hasRoute('warehouse')).toBe(true)
    expect(router.hasRoute('settings')).toBe(true)

    for (const route of ['members', 'marketing', 'finance']) {
      expect(router.hasRoute(route)).toBe(false)
    }
  })

  it('registers business analytics inside the authenticated merchant layout by default', () => {
    const analytics = router.resolve('/analytics')
    expect(analytics.name).toBe('analytics')
    expect(analytics.matched).toHaveLength(2)
    expect(analytics.meta.title).toBe('经营分析')
    expect(analytics.meta.public).toBeFalsy()
  })

  it('sends unknown direct links through the safe fallback route', () => {
    const resolved = router.resolve('/members')
    expect(resolved.matched).toHaveLength(1)
    expect(resolved.matched[0]?.redirect).toBe('/')
  })

  it('opens voluntary password changes in settings and enforces the standalone form for required changes', async () => {
    const authenticated = vi.spyOn(merchantSession, 'ensureAccessToken').mockResolvedValue(true)
    const user = vi.spyOn(merchantSession, 'getUser')
    const account = { userId: 'merchant', sessionId: 'session', audience: 'merchant-api', roles: ['MERCHANT'] } as const
    try {
      user.mockReturnValue({ ...account, roles: ['MERCHANT'], mustChangePassword: false })
      await router.push('/password/change')
      expect(router.currentRoute.value.fullPath).toBe('/settings?edit=password')

      user.mockReturnValue({ ...account, roles: ['MERCHANT'], mustChangePassword: true })
      await router.push('/settings')
      expect(router.currentRoute.value.name).toBe('change-password')
    } finally {
      authenticated.mockRestore()
      user.mockRestore()
    }
  })

  it('shows a recoverable login page and preserves the destination during a session service outage', async () => {
    const refresh = vi.spyOn(merchantSession, 'ensureAccessToken').mockRejectedValue(new Error('network error'))
    try {
      await router.push('/orders?orderId=pending')
      expect(router.currentRoute.value).toMatchObject({
        name: 'login', query: { redirect: '/orders?orderId=pending', notice: 'session-unavailable' },
      })
    } finally {
      refresh.mockRestore()
    }
  })
})
