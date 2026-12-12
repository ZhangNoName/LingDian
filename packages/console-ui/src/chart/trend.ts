import type { ChartColors } from './palette'
import type { ChartOption, TrendSeries } from './types'

export interface TrendProps {
  labels: string[]
  series: TrendSeries[]
  formatAxis: (value: number) => string
  tooltip: (index: number) => string
  integer?: boolean
  minInterval?: number
  loadError?: string
  selected?: number
  disabled?: boolean
}

export function trendOptions(props: TrendProps, colors: ChartColors, width: number): ChartOption {
  const { labels, series, formatAxis, tooltip, integer, disabled } = props
  const bars = series.some(item => item.type === 'bar')
  const dense = labels.length > Math.max(20, width / 12)
  const fontSize = 11
  return {
    grid: { top: 12, left: 4, right: 8, bottom: 5, outerBoundsMode: 'same' },
    textStyle: { fontFamily: 'system-ui, sans-serif' },
    tooltip: {
      show: !disabled, trigger: 'axis', renderMode: 'richText', confine: true,
      transitionDuration: 0, backgroundColor: colors.surface, borderColor: colors.grid,
      textStyle: { color: colors.text, fontSize: 12, lineHeight: 20 },
      axisPointer: {
        type: bars ? 'shadow' : 'line', snap: true,
        shadowStyle: { color: colors.primary, opacity: 0.1 },
        lineStyle: { color: colors.muted, type: 'dashed' },
      },
      formatter: params => {
        const item = Array.isArray(params) ? params[0] : params
        return item ? tooltip(item.dataIndex) : ''
      },
    },
    xAxis: {
      type: 'category', data: labels, boundaryGap: bars || labels.length === 1,
      axisTick: { show: false }, axisLine: { lineStyle: { color: colors.grid } },
      axisLabel: { fontSize, color: colors.muted, hideOverlap: true, showMinLabel: true, showMaxLabel: true },
    },
    yAxis: {
      type: 'value', min: 0, minInterval: integer ? 1 : props.minInterval, splitNumber: width < 360 ? 3 : 4,
      axisLabel: { fontSize, color: colors.muted, formatter: formatAxis },
      splitLine: { lineStyle: { color: colors.grid, type: 'dashed' } },
    },
    series: series.map(item => {
      const color = colors[item.color ?? 'primary']
      const base = { name: item.name, data: item.data, silent: disabled, cursor: 'default' }
      if (item.type === 'bar') return {
        ...base, type: 'bar', stack: item.stack, barMaxWidth: 40,
        itemStyle: { color, opacity: 0.76, borderRadius: item.stack || dense ? 0 : [3, 3, 0, 0] },
        emphasis: { itemStyle: { color, opacity: 1 } },
      }
      return {
        ...base, type: 'line', connectNulls: false, symbol: 'circle', showAllSymbol: true,
        symbolSize: (_, point) => {
          const i = point.dataIndex
          const isolated = item.data[i - 1] == null && item.data[i + 1] == null
          return dense && !isolated ? 0 : 6
        },
        lineStyle: { color, type: item.dashed ? 'dashed' : 'solid', width: 2 },
        itemStyle: { color, borderColor: colors.surface, borderWidth: 1.5 },
        emphasis: { scale: 1.5, itemStyle: { color } },
      }
    }),
  }
}
