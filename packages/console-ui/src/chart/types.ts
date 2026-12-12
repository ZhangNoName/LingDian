import type { ComposeOption } from 'echarts/core'
import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts'
import type { GridComponentOption, TooltipComponentOption } from 'echarts/components'

export type ChartOption = ComposeOption<
  BarSeriesOption | LineSeriesOption | GridComponentOption | TooltipComponentOption
>

export interface TrendSeries {
  name: string
  type: 'bar' | 'line'
  data: (number | null)[]
  color?: 'primary' | 'muted' | 'danger'
  stack?: string
  dashed?: boolean
}

export interface ComparisonRow {
  name: string
  value: number
  display: string
  detail?: string
  color?: 'primary' | 'muted' | 'warning'
}
