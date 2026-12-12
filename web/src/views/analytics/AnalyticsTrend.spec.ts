import { createApp, nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { AnalyticsDay } from '@lingdian/contracts'
import type { TrendChart as ConsoleTrendChart } from '@lingdian/console-ui/chart'
import { useLocale } from '@/i18n/locale'
import { totals, type AnalysisView } from './model'
import AnalyticsTrend from './AnalyticsTrend.vue'

let chart: InstanceType<typeof ConsoleTrendChart>['$props']
vi.mock('@lingdian/console-ui/chart', () => ({
  TrendChart: (props: typeof chart) => { chart = props; return null },
}))

function mount(view: AnalysisView, rows: Partial<AnalyticsDay>[]) {
  const days = rows.map((row, index) => ({
    date: `2026-03-${String(index + 1).padStart(2, '0')}`,
    totalOrders: 0, paidOrders: 0, refundedOrders: 0, salesCents: 0,
    purchaseCents: 0, receiptCount: 0, manualReceipts: 0, ...row,
  }))
  const app = createApp(AnalyticsTrend, { view, days, summary: totals(days) })
  const host = document.createElement('div')
  app.mount(host)
  const metric = async (name: string) => {
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === name)!
    button.click()
    await nextTick()
    expect(button.getAttribute('aria-pressed')).toBe('true')
  }
  return { app, host, metric }
}

describe('analytics trend', () => {
  it('selects the latest peak and synchronizes inspection, clicks and keyboard navigation', async () => {
    const { app, host, metric } = mount('sales', [
      { totalOrders: 3, paidOrders: 1, salesCents: 1234 },
      {},
      { totalOrders: 3, paidOrders: 2, salesCents: 101 },
    ])
    try {
      const slider = host.querySelector('[role="slider"]')!
      expect(chart.selected).toBe(2)
      expect(chart.labels).toEqual(['03/01', '03/02', '03/03'])
      expect(chart.series).toMatchObject([{ type: 'bar', name: '下单数', data: [3, 0, 3] }])
      chart.onInspect!(1)
      await nextTick()
      expect(slider.getAttribute('aria-valuetext')).toBe('2026-03-02 · 0')
      chart.onSelect!(0)
      await nextTick()
      expect(slider.getAttribute('aria-valuenow')).toBe('1')
      for (const [key, index] of [['End', 2], ['ArrowLeft', 1], ['PageDown', 0], ['PageUp', 2]] as const) {
        slider.dispatchEvent(new KeyboardEvent('keydown', { key }))
        await nextTick()
        expect(chart.selected).toBe(index)
      }
      await metric('有效成交额')
      expect(chart.selected).toBe(0)
      expect(chart.series[0]?.data).toEqual([1234, 0, 101])
      expect(chart.tooltip(2)).toBe('2026-03-03\n有效成交额 · ¥1.01')
      expect(slider.getAttribute('aria-valuetext')).toBe('2026-03-01 · ¥12.34')
    } finally {
      app.unmount()
    }
  })

  it('keeps one manual receipt visible and shows the empty state for unrecorded purchases', async () => {
    const { locale } = useLocale()
    const { app, host, metric } = mount('purchases', [{ manualReceipts: 1 }])
    try {
      expect(chart.selected).toBe(0)
      expect(chart.series[0]?.data).toEqual([1])
      locale.value = 'en-US'
      await nextTick()
      expect(chart.tooltip(0)).toBe('2026-03-01\nManual stock entries · 1')
      await metric('Purchases received')
      expect(host.querySelector('[role="slider"]')).toBeNull()
      expect(host.textContent).toContain('No activity for this metric')
      await metric('Manual stock entries')
      expect(host.querySelector('[role="slider"]')?.getAttribute('aria-valuemax')).toBe('1')
    } finally {
      app.unmount()
      locale.value = 'zh-CN'
    }
  })
})
