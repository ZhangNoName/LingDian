import { computed } from 'vue'
import { useLocale } from '@/i18n/locale'
import { isMoney, type Metric } from './model'

const zh = {
  chartError: '图表加载失败，请刷新页面。',
  views: '分析类型', sales: '销售分析', purchases: '进货分析', range: '日期范围',
  1: '今天', 7: '近 7 天', 30: '近 30 天', query: '查询', refresh: '刷新', retry: '重试',
  export: '导出完整经营分析快照 · CSV', loading: '正在加载经营分析…', error: '经营数据加载失败，请重试。',
  invalid: '请选择有效的起止日期，最多 366 天。', tooLarge: '汇总数据超出范围，请缩短查询日期。',
  orders: '订单明细', receipts: '收货报表', history: '入库记录', replenish: '补货建议',
  purchaseOrders: '查看采购单', store: '门店', timeZone: '时区', previous: '上期', current: '本期',
  salesCents: '有效成交额', paidOrders: '成交订单数', totalOrders: '下单数', averageSale: '成交客单价',
  refundedOrders: '已退款订单数', conversion: '成交率', purchaseCents: '采购收货金额',
  receiptCount: '收货批次', averageReceipt: '平均每批金额', manualReceipts: '手动入库笔数',
  salesTrend: '销售趋势', purchaseTrend: '进货趋势', date: '日期', trendMetric: '趋势指标',
  productRank: '商品销售排行', purchaseRank: '进货金额排行', materials: '原料', suppliers: '供应商',
  product: '商品', variant: '规格', quantity: '销量', amount: '商品小计', cost: '收货金额',
  received: '收货量', unit: '单位', averagePrice: '平均进价', details: '查看收货明细',
  daily: '每日明细', top: '前 10', emptyOrders: '这段时间没有订单', emptySales: '暂无成交商品',
  emptyPurchase: '这段时间没有采购收货或手动入库记录', emptyReceipts: '暂无采购收货记录',
  noValue: '这段时间没有对应记录', summary: '经营汇总',
}
export type Key = keyof typeof zh
const en: Record<Key, string> = {
  views: 'Analysis', sales: 'Sales', purchases: 'Purchasing', range: 'Date range',
  chartError: 'Could not load the chart. Reload the page.',
  1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days', query: 'Apply', refresh: 'Refresh', retry: 'Retry',
  export: 'Export full business analytics snapshot · CSV', loading: 'Loading analytics…', error: 'Could not load analytics. Please retry.',
  invalid: 'Select a valid range of up to 366 days.', tooLarge: 'Totals exceed the supported range. Select a shorter period.',
  orders: 'View orders', receipts: 'Receipt report', history: 'Stock receipts', replenish: 'Replenishment',
  purchaseOrders: 'View purchase orders', store: 'Store', timeZone: 'Time zone', previous: 'Previous', current: 'Current',
  salesCents: 'Sales', paidOrders: 'Paid orders', totalOrders: 'Orders', averageSale: 'Avg. order value',
  refundedOrders: 'Refunded orders', conversion: 'Paid share', purchaseCents: 'Purchases received',
  receiptCount: 'Receipts', averageReceipt: 'Avg. receipt value', manualReceipts: 'Manual stock entries',
  salesTrend: 'Sales trend', purchaseTrend: 'Purchasing trend', date: 'Date', trendMetric: 'Trend metric',
  productRank: 'Sales by product', purchaseRank: 'Purchases by cost', materials: 'Ingredient', suppliers: 'Supplier',
  product: 'Product', variant: 'Variant', quantity: 'Sold', amount: 'Subtotal', cost: 'Cost',
  received: 'Received', unit: 'Unit', averagePrice: 'Avg. unit cost', details: 'View receipts',
  daily: 'Daily breakdown', top: 'Top 10', emptyOrders: 'No orders in this period', emptySales: 'No products sold',
  emptyPurchase: 'No purchases received or manual stock entries in this period', emptyReceipts: 'No purchase receipts',
  noValue: 'No activity for this metric', summary: 'Business summary',
}
export function useAnalyticsLocale() {
  const { locale } = useLocale()
  const t = (key: Key) => (locale.value === 'en-US' ? en : zh)[key]
  const currency = computed(() => new Intl.NumberFormat(locale.value, {
    style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol',
  }))
  const money = (cents: number | null) => cents === null ? '—' : currency.value.format(cents / 100)
  const number = (value: number) => value.toLocaleString(locale.value, { maximumFractionDigits: 3 })
  const percent = (value: number | null, signed = false) => value === null ? '—' :
    value.toLocaleString(locale.value, { style: 'percent', maximumFractionDigits: 1, signDisplay: signed ? 'exceptZero' : 'auto' })
  const format = (value: number | null, key: Metric) =>
    value === null ? '—' : isMoney(key) ? money(value) : number(value)
  return { locale, t, money, number, percent, format }
}
