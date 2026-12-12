import { TrendChart } from '@lingdian/console-ui/chart'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { formatCount, formatLatency } from './format'
import MonitoringTrend from './MonitoringTrend.vue'

describe('MonitoringTrend', () => {
  it('renders with the lazy SVG engine, reuses the instance on refresh and disposes it on unmount', async () => {
    // jsdom has no layout or canvas. Give ECharts a real viewport and let it use its text fallback.
    vi.stubGlobal('ResizeObserver', class {
      callback: (entries: { contentRect: DOMRect }[]) => void
      constructor(callback: (entries: { contentRect: DOMRect }[]) => void) { this.callback = callback }
      observe() { queueMicrotask(() => this.callback([{ contentRect: new DOMRect(0, 0, 450, 180) }])) }
      disconnect() {}
    })
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(450)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(180)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const point = { minute: '2026-07-11T09:17:00', value: 21, label: '21 ms' }
    const wrapper = mount(MonitoringTrend, {
      props: { title: 'P95', minutes: 15, formatAxis: formatLatency, points: [point] },
    })
    const host = wrapper.get('[data-slot="chart"]').element
    try {
      await vi.waitFor(() => expect(host.querySelector('svg path'), host.textContent ?? '').not.toBeNull(), { timeout: 4000 })
      const svg = host.querySelector('svg')
      expect(svg?.textContent).toContain('09:17')
      await wrapper.setProps({ points: [{ ...point, minute: '2026-07-11T09:18:00' }] })
      expect(host.querySelector('svg')).toBe(svg)
      expect(svg?.textContent).toContain('09:18')
    } finally {
      wrapper.unmount()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
    expect(host.querySelector('svg')).toBeNull()
  })

  it('stacks non-5xx and 5xx requests without double-counting or replacing missing minutes with zeros', async () => {
    const wrapper = mount(MonitoringTrend, {
      props: {
        title: '每分钟请求量', minutes: 15, formatAxis: formatCount, showErrors: true,
        points: [
          { minute: '2026-07-11T00:00:00', value: 0, label: '0 次请求' },
          { minute: '2026-07-11T00:01:00', value: 2, errors: 2, label: '2 次请求，2 次 5xx' },
          { minute: '2026-07-11T00:03:00', value: 1234, errors: 4, label: '1,234 次请求，4 次 5xx' },
        ],
      },
    })
    const chart = wrapper.getComponent(TrendChart)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('每分钟请求量')
    expect(chart.props('integer')).toBe(true)
    expect(chart.props('labels')).toHaveLength(15)
    expect(chart.props('labels')[0]).toBe('23:49')
    expect(chart.props('labels').at(-1)).toBe('00:03')
    expect(chart.props('series')).toMatchObject([
      { name: '非 5xx 请求', type: 'bar', stack: 'requests', data: [...Array(11).fill(null), 0, 0, null, 1230] },
      { name: '5xx 错误', type: 'bar', stack: 'requests', color: 'danger', data: [...Array(11).fill(null), 0, 2, null, 4] },
    ])
    expect(chart.props('tooltip')(13)).toBe('00:02\n暂无数据')
    expect(chart.props('tooltip')(14)).toBe('00:03\n全部请求 1,234 次\n非 5xx 请求 1,230 次\n5xx 错误 4 次')

    await wrapper.setProps({ minutes: 60 })
    expect(chart.props('labels')).toHaveLength(60)
    expect(chart.props('labels')[0]).toBe('23:04')
    expect(chart.props('series')[0]!.data[59]).toBe(1230)
  })

  it('keeps isolated P95 samples, gaps and the upper bucket label', () => {
    const wrapper = mount(MonitoringTrend, {
      props: {
        title: '每分钟 P95 响应耗时', minutes: 60, formatAxis: formatLatency,
        points: [
          { minute: '2026-07-11T11:57:00', value: 10000, label: '≥ 10 s' },
          { minute: '2026-07-11T11:58:00', value: null, label: '—' },
          { minute: '2026-07-11T11:59:00', value: 12, label: '12 ms' },
        ],
      },
    })
    const chart = wrapper.getComponent(TrendChart)
    expect(chart.props('integer')).toBe(false)
    expect(chart.props('minInterval')).toBe(1)
    expect(chart.props('series')).toMatchObject([
      { type: 'line', data: [...Array(57).fill(null), 10000, null, 12] },
    ])
    expect(chart.props('tooltip')(57)).toBe('11:57\nP95 响应耗时 ≥ 10 s')
  })

  it('shows the latency empty state until the first sample, including a zero value', async () => {
    const props = { title: '每分钟 P95 响应耗时', minutes: 15, formatAxis: formatLatency }
    const minute = '2026-07-11T12:00:00'
    const wrapper = mount(MonitoringTrend, { props: { ...props, points: [{ minute, value: null, label: '—' }] } })
    expect(wrapper.findComponent(TrendChart).exists()).toBe(false)
    expect(wrapper.text()).toContain('所选时段暂无响应耗时')
    await wrapper.setProps({ points: [{ minute, value: 0, label: '0 ms' }] })
    expect(wrapper.getComponent(TrendChart).props('series')[0]!.data.at(-1)).toBe(0)
  })
})
