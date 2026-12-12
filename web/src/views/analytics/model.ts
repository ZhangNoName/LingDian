import type { AnalyticsTotals, MerchantAnalytics } from '@lingdian/contracts'
import { dateInput, periodFromDates } from '@/views/warehouse/activity-state'
import { receiptQuery } from '@/views/warehouse/purchasing/analysis-state'

export type AnalysisView = 'sales' | 'purchases'
export type Period = { fromDate: string; toDate: string }
export const presets = [1, 7, 30] as const

export function preset(days: number, now = new Date()): Period {
  const start = new Date(now)
  start.setDate(start.getDate() - days + 1)
  return { fromDate: dateInput(start), toDate: dateInput(now) }
}

export function validPeriod(from: unknown, to: unknown): Period | null {
  if (typeof from !== 'string' || typeof to !== 'string') return null
  try {
    periodFromDates(from, to)
    return { fromDate: from, toDate: to }
  } catch {
    return null
  }
}

export function receiptTarget({ startAt, endAt }: Pick<MerchantAnalytics, 'startAt' | 'endAt'>,
  filter: { itemId?: string; supplierId?: string } = {}) {
  return { name: 'warehouse', query: { view: 'purchases', purchaseView: 'report', ...receiptQuery({ startAt, endAt, ...filter }) } }
}

export function totals(days: AnalyticsTotals[]): AnalyticsTotals {
  const result: AnalyticsTotals = {
    salesCents: 0, paidOrders: 0, totalOrders: 0, refundedOrders: 0,
    purchaseCents: 0, receiptCount: 0, manualReceipts: 0,
  }
  for (const day of days) {
    for (const key of Object.keys(result) as (keyof AnalyticsTotals)[]) {
      result[key] += day[key]
      if (!Number.isSafeInteger(result[key]) || day[key] < 0) throw Error('analytics.tooLarge')
    }
  }
  return result
}

export function average(total: number, count: number) {
  return count > 0 ? total / count : null
}

export function change(current: number | null, previous: number | null) {
  if (current === null || !previous) return null
  return (current - previous) / previous
}

export const metrics = {
  sales: ['salesCents', 'totalOrders', 'paidOrders', 'averageSale'],
  purchases: ['purchaseCents', 'receiptCount', 'averageReceipt', 'manualReceipts'],
} as const
export type Metric = keyof AnalyticsTotals | 'averageSale' | 'averageReceipt'

export function metricValue(row: AnalyticsTotals, key: Metric) {
  if (key === 'averageSale') return average(row.salesCents, row.paidOrders)
  if (key === 'averageReceipt') return average(row.purchaseCents, row.receiptCount)
  return row[key]
}

export function isMoney(key: Metric) {
  return key === 'salesCents' || key === 'purchaseCents' || key === 'averageSale' || key === 'averageReceipt'
}
