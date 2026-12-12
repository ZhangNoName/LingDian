<script setup lang="ts">
import { ref } from 'vue'
import ChartSurface from './ChartSurface.vue'
import type { ChartColors } from './palette'
import type { ChartOption, ComparisonRow } from './types'

const props = defineProps<{
  rows: ComparisonRow[]
  label: string
  max?: number
  rank?: boolean
  compact?: boolean
}>()
const frame = ref<HTMLElement>()

// One chart for the list. Align its grids with the real rows so translated labels
// can wrap and links, numbers and keyboard focus remain native HTML.
function options(colors: ChartColors): ChartOption {
  const box = frame.value!.getBoundingClientRect()
  const tracks = Array.from(frame.value!.querySelectorAll('[data-track]'))
  const maximum = props.max ?? Math.max(...props.rows.map(row => row.value))
  return {
    grid: tracks.map(track => {
      const { top, left, width, height } = track.getBoundingClientRect()
      return { top: top - box.top, left: left - box.left, width, height, outerBoundsMode: 'none' }
    }),
    xAxis: props.rows.map((_, gridIndex) => ({ gridIndex, type: 'value', show: false, min: 0, max: maximum > 0 ? maximum : 1 })),
    yAxis: props.rows.map((_, gridIndex) => ({ gridIndex, type: 'category', show: false, data: [''] })),
    series: props.rows.map((row, i) => ({
      type: 'bar', xAxisIndex: i, yAxisIndex: i, silent: true, data: [row.value],
      barWidth: '100%', showBackground: true, backgroundStyle: { color: colors.track, borderRadius: 6 },
      itemStyle: { color: colors[row.color ?? 'primary'], opacity: 0.82, borderRadius: 6 },
    })),
  }
}
</script>

<template>
  <div ref="frame" class="relative min-w-0">
    <ol :aria-label="label" class="grid text-sm tabular-nums"
      :class="compact ? 'grid-cols-[minmax(0,max-content)_minmax(2rem,1fr)_minmax(0,max-content)] gap-x-3 gap-y-1' : 'gap-3'">
      <li v-for="(row, index) in rows" :key="index"
        :class="compact ? 'col-span-3 grid min-h-5 grid-cols-subgrid items-center' : 'flex items-start gap-2'">
        <template v-if="compact">
          <span class="min-w-0 wrap-anywhere"><slot name="name" :index="index">{{ row.name }}</slot></span>
          <span data-track class="h-1.5" aria-hidden="true" />
          <span class="wrap-anywhere text-right font-medium">{{ row.display }}</span>
        </template>
        <template v-else>
          <span v-if="rank" class="w-5 shrink-0 text-center font-semibold"
            :class="index < 3 ? 'text-primary' : 'text-muted-foreground'">{{ index + 1 }}</span>
          <div class="min-w-0 flex-1 wrap-anywhere">
            <div class="flex flex-wrap items-baseline justify-between gap-x-3">
              <span class="min-w-0 flex-1 basis-20 font-medium">{{ row.name }}</span>
              <span class="font-semibold">{{ row.display }}</span>
            </div>
            <p v-if="row.detail" class="mt-0.5 text-xs text-muted-foreground">{{ row.detail }}</p>
            <div data-track class="mt-1.5 h-1.5" aria-hidden="true" />
          </div>
          <slot name="action" :index="index" />
        </template>
      </li>
    </ol>
    <ChartSurface v-if="rows.length" class="pointer-events-none absolute inset-0" aria-hidden="true"
      :options="options" disabled />
  </div>
</template>
