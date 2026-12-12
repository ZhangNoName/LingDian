import { graphic, init, use } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'

use([BarChart, LineChart, GridComponent, TooltipComponent, SVGRenderer])

export function mountChart(element: HTMLElement) {
  const chart = init(element, undefined, { renderer: 'svg' })
  let guide: InstanceType<typeof graphic.Line> | undefined
  // A zero bar or a missing stock balance has no symbol to highlight.
  function select(index: number | undefined, stroke: string) {
    if (index === undefined) {
      guide?.hide()
      return
    }
    const x = chart.convertToPixel({ xAxisIndex: 0 }, index)
    const y = chart.convertToPixel({ yAxisIndex: 0 }, 0)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (!guide) {
      guide = new graphic.Line({ silent: true, z: 1 })
      chart.getZr().add(guide)
    }
    guide.attr({
      invisible: false,
      shape: { x1: x, x2: x, y1: 12, y2: y },
      style: { stroke, lineDash: [3, 3], opacity: 0.72 },
    })
    chart.dispatchAction({ type: 'highlight', dataIndex: index })
  }
  return { chart, select }
}
