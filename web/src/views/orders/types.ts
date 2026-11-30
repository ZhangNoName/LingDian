import type { OrderStatus } from '@lingdian/contracts'

export type { OrderSource, OrderStatus, OrderSummaryStatsContract as OrderSummaryResponse, OrderType, PaymentChannel } from '@lingdian/contracts'
export type { OrderDetail, OrderFilters, OrderListItem, OrderPageResponse } from '@/services/orders'

export type OrderSummaryMetric = {
  label: string
  value: string | number
  tone?: 'warning' | 'success' | 'info'
}

export type OrderStatusAction = {
  label: string
  value: OrderStatus
}

export type OrderQuickAction = {
  label: string
  value: OrderStatus | 'WECHAT_PAYMENT'
}
