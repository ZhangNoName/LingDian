import { createApp, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MerchantAnalytics } from '@lingdian/contracts'
import { merchantStore } from '@/auth/merchant-store'
import { clearMerchantViewData } from '@/lib/merchant-view-data'
import { getMerchantAnalytics } from '@/services/analytics'
import { buildCsv } from '@/views/warehouse/report'
import { analyticsRows } from './export'
import { useAnalyticsLocale } from './locale'
import { average, change, metricValue, preset, totals, validPeriod } from './model'
import Analytics from './index.vue'

vi.mock('@/services/analytics', () => ({ getMerchantAnalytics: vi.fn() }))

const empty = {
  salesCents: 0, totalOrders: 0, paidOrders: 0, refundedOrders: 0,
  purchaseCents: 0, receiptCount: 0, manualReceipts: 0,
}
const data: MerchantAnalytics = {
  storeId: 'store', startAt: '2026-12-09T16:00:00.000Z', endAt: '2026-12-11T16:00:00.000Z',
  days: [
    { ...empty, date: '2026-12-10', salesCents: 2000, totalOrders: 3, paidOrders: 2, refundedOrders: 1, purchaseCents: 1300, receiptCount: 2 },
    { ...empty, date: '2026-12-11', salesCents: 1000, totalOrders: 1, paidOrders: 1, manualReceipts: 3 },
  ],
  previous: { ...empty, purchaseCents: 1000, receiptCount: 1 },
  products: [{ productName: '热咖啡', skuName: '小杯', quantity: 3, amountCents: 3000 }],
  suppliers: [{ supplierName: '供应商甲', supplierId: 's1', costCents: 1300, receiptCount: 2 }],
  materials: [{ itemName: '牛奶', itemId: 'i1', unit: 'L', quantity: 2.5, costCents: 1300, receiptCount: 2 }],
}

afterEach(() => {
  merchantStore.clear()
  clearMerchantViewData()
  vi.clearAllMocks()
})
async function mount() {
  merchantStore.updateSession('merchant', ['store'])
  const app = createApp(Analytics)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['analytics', 'warehouse', 'orders'].map(name => ({ path: '/' + name, name, component: { render: () => null } })),
  })
  await router.push('/analytics?fromDate=2026-12-10&toDate=2026-12-11')
  app.use(router)
  const host = document.createElement('div')
  app.mount(host)
  const button = (name: string) => [...host.querySelectorAll('button')].find(element =>
    element.textContent?.trim() === name || element.getAttribute('aria-label') === name)!
  return { app, router, host, button }
}

describe('business analytics', () => {
  it('uses inclusive local dates and validates date ranges, including leap years', () => {
    expect(preset(7, new Date(2026, 0, 1))).toEqual({ fromDate: '2025-12-26', toDate: '2026-01-01' })
    expect(validPeriod('2024-01-01', '2024-12-31')).not.toBeNull()
    expect(validPeriod('2024-01-01', '2025-01-01')).toBeNull()
    expect(validPeriod('2026-02-29', '2026-03-02')).toBeNull()
    expect(validPeriod('2026-12-11', '2026-12-10')).toBeNull()
  })

  it('calculates totals and weighted averages without adding unpriced movements to receipts', () => {
    const all = totals(data.days)
    expect(all).toMatchObject({ purchaseCents: 1300, receiptCount: 2, manualReceipts: 3, paidOrders: 3 })
    expect(metricValue(all, 'averageSale')).toBe(1000)
    expect(metricValue(all, 'averageReceipt')).toBe(650)
    expect(average(1300, 2.5)).toBe(520)
    expect(average(0, 0)).toBeNull()
    expect(change(1, 0)).toBeNull()
    expect(change(0, 20)).toBe(-1)
    expect(() => totals([{ ...empty, purchaseCents: Number.MAX_SAFE_INTEGER }, ...data.days])).toThrow()
  })

  it('exports every date and both sets of rankings with formula-safe names', () => {
    const csv = buildCsv(analyticsRows(data, '=foo', 'Asia/Shanghai', useAnalyticsLocale().t))
    for (const text of ["'=foo", '2026-12-10', '2026-12-11', '供应商甲', '5.20', '牛奶', '热咖啡', '13.00', '75.00%']) {
      expect(csv).toContain(text)
    }
    const halfCent = { ...data, days: [{ ...data.days[0]!, salesCents: 201, paidOrders: 2 }] }
    expect(analyticsRows(halfCent, '', 'UTC', useAnalyticsLocale().t)).toContainEqual(['成交客单价', '1.01', ''])
  })

  it('changes panels without refetching, renders prices and preserves filters when drilling down', async () => {
    vi.mocked(getMerchantAnalytics).mockResolvedValue(data)
    const { app, router, host, button } = await mount()
    try {
      await vi.waitFor(() => expect(host.textContent).toContain('热咖啡'))
      const sales = host.querySelector('[aria-label="商品销售排行"]')!
      expect(sales.textContent).toContain('小杯 · 销量 3')
      expect(sales.textContent).toContain('¥30.00')
      expect(sales.querySelector('a')).toBeNull()
      await router.push({ name: 'analytics', query: { ...router.currentRoute.value.query, view: 'purchases' } })
      await nextTick()
      expect(getMerchantAnalytics).toHaveBeenCalledTimes(1)
      expect(host.textContent).toContain('牛奶')
      expect(host.textContent).toContain('¥5.20')
      expect(host.textContent).toContain('+30%')
      expect(host.querySelector('a[href*="receiptItemId=i1"]')?.getAttribute('aria-label')).toBe('查看收货明细 · 牛奶')
      button('供应商').click()
      await nextTick()
      expect(host.textContent).toContain('供应商甲')
      expect(host.querySelector('a[href*="receiptItemId=i1"]')).toBeNull()
      expect(host.textContent).toContain('收货批次 2')
      const href = host.querySelector('a[href*="receiptSupplierId=s1"]')!.getAttribute('href')!
      expect(router.resolve(href).query).toMatchObject({
        view: 'purchases', purchaseView: 'report', receiptStartAt: data.startAt, receiptEndAt: data.endAt,
      })
      button('每日明细').click()
      await nextTick()
      await vi.waitFor(() => expect(host.querySelectorAll('tbody tr')).toHaveLength(2))
      expect(host.querySelector('tbody tr')?.textContent).toContain('2026-12-11')
      expect(host.querySelectorAll('a[aria-label^="入库记录 "]')).toHaveLength(1)
    } finally { app.unmount() }
  })

  it('hides stale results and allows retry after a failure or mismatched store', async () => {
    vi.mocked(getMerchantAnalytics).mockResolvedValueOnce({ ...data, storeId: 'other' }).mockResolvedValueOnce(data)
    const { app, host, button } = await mount()
    try {
      await vi.waitFor(() => expect(host.querySelector('[role=alert]')).toBeTruthy())
      expect(host.textContent).not.toContain('热咖啡')
      expect(button('导出完整经营分析快照 · CSV').disabled).toBe(true)
      button('重试').click()
      await vi.waitFor(() => expect(host.textContent).toContain('热咖啡'))
    } finally { app.unmount() }
  })
})
