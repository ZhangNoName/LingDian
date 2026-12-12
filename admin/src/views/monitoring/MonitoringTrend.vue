<script setup lang="ts">
import { computed } from 'vue'
import { Card } from '@lingdian/console-ui/card'
import { TrendChart, type TrendSeries } from '@lingdian/console-ui/chart'
import { formatClock, formatCount } from './format'

const props = defineProps<{
  title: string
  minutes: number
  points: { minute: string; value: number | null; label: string; errors?: number }[]
  formatAxis: (value: number) => string
  showErrors?: boolean
}>()

const chart = computed(() => {
  const last = props.points.at(-1)
  if (!last) return

  const start = Date.parse(last.minute) - (props.minutes - 1) * 60_000
  const times = Array.from({ length: props.minutes }, (_, index) => start + index * 60_000)
  const byTime = new Map(props.points.map((point) => [Date.parse(point.minute), point]))
  const samples = times.map((time) => byTime.get(time))
  if (!samples.some((point) => point?.value != null)) return

  const labels = times.map((time) => formatClock(time))
  const series: TrendSeries[] = props.showErrors ? [
    {
      name: '非 5xx 请求', type: 'bar', color: 'primary', stack: 'requests',
      data: samples.map((point) => point?.value == null ? null : point.value - (point.errors ?? 0)),
    },
    {
      name: '5xx 错误', type: 'bar', color: 'danger', stack: 'requests',
      data: samples.map((point) => point?.value == null ? null : point.errors ?? 0),
    },
  ] : [
    { name: 'P95 响应耗时', type: 'line', data: samples.map((point) => point?.value ?? null) },
  ]

  function tooltip(index: number) {
    const point = samples[index]
    if (point?.value == null) return `${labels[index]}\n暂无数据`
    if (!props.showErrors) return `${labels[index]}\nP95 响应耗时 ${point.label}`
    return [
      labels[index],
      `全部请求 ${formatCount(point.value)} 次`,
      ...series.map(({ name, data }) => `${name} ${formatCount(data[index] ?? 0)} 次`),
    ].join('\n')
  }

  return { labels, series, tooltip }
})
</script>

<template>
  <Card class="min-w-0 gap-4 p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">{{ title }}</h2>
      <div v-if="showErrors && chart" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span v-for="item in chart.series" :key="item.name" class="inline-flex items-center gap-1.5">
          <span class="size-2 rounded-full" :class="item.color === 'danger' ? 'bg-destructive' : 'bg-primary'" />
          {{ item.name }}
        </span>
      </div>
    </div>
    <TrendChart v-if="chart" class="h-44 sm:h-48" :aria-label="title"
      :labels="chart.labels" :series="chart.series" :format-axis="formatAxis"
      :tooltip="chart.tooltip" :integer="showErrors" :min-interval="1" />
    <p v-else class="grid h-44 place-items-center text-sm text-muted-foreground sm:h-48">
      {{ showErrors ? '所选时段暂无请求数据' : '所选时段暂无响应耗时' }}
    </p>
  </Card>
</template>
