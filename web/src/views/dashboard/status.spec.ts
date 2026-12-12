import { createApp, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it, vi } from 'vitest'
import { useLocale } from '@/i18n/locale'
import { clearMerchantViewData } from '@/lib/merchant-view-data'
import { getMerchantDashboard } from '@/services/dashboard'
import Dashboard from './index.vue'

vi.mock('@/services/dashboard', () => ({ getMerchantDashboard: vi.fn() }))

it('keeps zero-count statuses and localized badges in the order chart while excluding deleted orders', async () => {
  const period = { startAt: '2026-12-09T16:00:00.000Z', endAt: '2026-12-11T16:00:00.000Z' }
  vi.mocked(getMerchantDashboard).mockResolvedValue({
    ...period, generatedAt: period.endAt, storeId: 'store', currency: 'CNY',
    orders: {
      total: 1234, paid: 1234, completed: 1234, pendingPayment: 0, refunding: 0,
      refunded: 0, cancelled: 0, timedOut: 0, failed: 0, paidAmount: 1234,
    },
    statuses: [
      { status: 'CREATING', count: 0 },
      { status: 'PENDING_PAYMENT', count: 0 },
      { status: 'PAID', count: 0 },
      { status: 'PREPARING', count: 0 },
      { status: 'READY', count: 0 },
      { status: 'DELETED', count: 8 },
      { status: 'COMPLETED', count: 1234 },
      { status: 'TIMED_OUT', count: 0 },
      { status: 'REFUNDING', count: 0 },
      { status: 'REFUNDED', count: 0 },
      { status: 'CANCELLED', count: 0 },
      { status: 'FAILED', count: 0 },
    ],
    operations: {
      openAlerts: 0, acknowledgedAlerts: 0, outOfStockMaterials: 0, lowStockMaterials: 0,
      pendingFulfillmentOrders: 0, expiredStockHoldOrders: 0,
    },
    orderTypes: [], topItems: [],
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
  })
  await router.push({ path: '/', query: period })
  const host = document.createElement('div')
  const app = createApp(Dashboard).use(router)
  const { locale } = useLocale()
  const original = locale.value
  try {
    locale.value = 'zh-CN'
    app.mount(host)
    await vi.waitFor(() => expect(host.querySelector('[aria-label="订单状态"]')).toBeTruthy())
    const chart = host.querySelector('[aria-label="订单状态"]')!
    expect(chart.querySelectorAll('[data-slot="badge"]')).toHaveLength(11)
    expect(chart.textContent).toMatch(/待付款\s*0/)
    expect(chart.textContent).toMatch(/已完成\s*1,234/)
    expect(chart.textContent).not.toContain('已删除')
    expect(chart.querySelector('[data-variant="success"]')?.textContent).toBe('已完成')
    locale.value = 'en-US'
    await nextTick()
    expect(host.querySelector('[aria-label="Order status"]')?.textContent).toContain('Awaiting payment')
    expect(getMerchantDashboard).toHaveBeenCalledTimes(1)
  } finally {
    app.unmount()
    locale.value = original
    clearMerchantViewData()
  }
})
