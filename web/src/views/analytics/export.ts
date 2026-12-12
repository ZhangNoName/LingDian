import type { AnalyticsTotals, MerchantAnalytics } from '@lingdian/contracts'
import type { Key } from './locale'
import { average, isMoney, metrics, metricValue, totals } from './model'

type Cell = string | number
const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 })
const yuan = (cents: number | null) => cents === null ? '' : decimal.format(cents / 100)
const conversion = (row: AnalyticsTotals) => row.totalOrders ? decimal.format(row.paidOrders / row.totalOrders * 100) + '%' : ''

export function analyticsRows(data: MerchantAnalytics, store: string, timeZone: string, t: (key: Key) => string) {
  const current = totals(data.days)
  const rows: Cell[][] = [
    [t('store'), store, data.storeId],
    [t('range'), data.days[0]!.date, data.days.at(-1)!.date, t('timeZone'), timeZone],
    [t('summary') + ' (CNY)', t('current'), t('previous')],
  ]
  for (const key of [...metrics.sales, 'refundedOrders', ...metrics.purchases] as const) {
    rows.push([t(key), ...[current, data.previous].map(row => {
      const value = metricValue(row, key)
      return isMoney(key) ? yuan(value) : value ?? ''
    })])
  }
  rows.push([t('conversion'), conversion(current), conversion(data.previous)])
  rows.push([], [t('daily') + ' (CNY)'], [
    t('date'), t('totalOrders'), t('paidOrders'), t('conversion'), t('refundedOrders'), t('salesCents'), t('averageSale'),
    t('purchaseCents'), t('receiptCount'), t('averageReceipt'), t('manualReceipts'),
  ])
  for (const row of data.days) {
    rows.push([row.date, row.totalOrders, row.paidOrders, conversion(row), row.refundedOrders, yuan(row.salesCents),
      yuan(metricValue(row, 'averageSale')), yuan(row.purchaseCents), row.receiptCount,
      yuan(metricValue(row, 'averageReceipt')), row.manualReceipts])
  }
  rows.push([], [t('productRank'), t('top')], [t('product'), t('variant'), t('quantity'), t('amount') + ' (CNY)'])
  for (const row of data.products) rows.push([row.productName, row.skuName ?? '', row.quantity, yuan(row.amountCents)])
  rows.push([], [t('purchaseRank'), t('top')], [t('suppliers'), t('receiptCount'), t('cost') + ' (CNY)'])
  for (const row of data.suppliers) rows.push([row.supplierName, row.receiptCount, yuan(row.costCents)])
  rows.push([], [t('purchaseRank'), t('top')], [
    t('materials'), t('received'), t('unit'), t('receiptCount'), t('averagePrice') + ' (CNY)', t('cost') + ' (CNY)',
  ])
  for (const row of data.materials) {
    rows.push([row.itemName, row.quantity, row.unit, row.receiptCount, yuan(average(row.costCents, row.quantity)), yuan(row.costCents)])
  }
  return rows
}
