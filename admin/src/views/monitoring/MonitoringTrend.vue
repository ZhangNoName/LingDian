<script setup lang="ts">
import { computed } from 'vue'
import { Card } from '@lingdian/console-ui/card'
import { formatClock } from './format'

const props = defineProps<{
  title: string
  minutes: number
  points: { minute: string; value: number | null; label: string; errors?: number }[]
  formatAxis: (value: number) => string
  showErrors?: boolean
}>()

const hasPoints = computed(() => props.points.some((point) => point.value !== null))
const ceiling = computed(() => {
  const largest = Math.max(1, ...props.points.map((point) => point.value ?? 0))
  const power = 10 ** Math.floor(Math.log10(largest))
  const factor = [2, 5, 10].find((step) => step * power >= largest) ?? 10
  return factor * power
})
const position = (value: number) => `${value / ceiling.value * 100}%`
const time = (value: string) => formatClock(new Date(value))
const last = computed(() => props.points[props.points.length - 1]?.minute)
const start = computed(() => last.value ? new Date(Date.parse(last.value) - (props.minutes - 1) * 60_000) : undefined)
const grid = computed(() => `repeat(${props.minutes}, minmax(0, 1fr))`)
</script>

<template>
  <Card class="min-w-0 gap-4 p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">{{ title }}</h2>
      <div v-if="showErrors" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full bg-primary" />全部请求</span>
        <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full bg-destructive" />其中 5xx</span>
      </div>
    </div>
    <div v-if="hasPoints" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-2 text-xs text-muted-foreground" aria-hidden="true">
      <div class="flex h-36 flex-col justify-between text-right tabular-nums sm:h-40">
        <span>{{ formatAxis(ceiling) }}</span>
        <span>{{ formatAxis(0) }}</span>
      </div>
      <div class="relative grid h-36 items-end gap-px border-y sm:h-40 sm:gap-0.5" :style="{ gridTemplateColumns: grid }">
        <div class="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed" />
        <div v-for="(point, index) in points" :key="point.minute" class="relative h-full min-w-0"
          :style="{ gridColumn: minutes - points.length + index + 1, gridRow: 1 }"
          :title="`${time(point.minute)} · ${point.label}`">
          <div v-if="point.value" class="absolute inset-x-0 bottom-0 bg-primary/75" :style="{height: position(point.value)}" />
          <div v-if="point.errors" class="absolute inset-x-0 bottom-0 bg-destructive" :style="{height: position(point.errors)}" />
        </div>
      </div>
      <div class="col-start-2 flex justify-between tabular-nums">
        <span v-if="start">{{ formatClock(start) }}</span>
        <span v-if="last">{{ time(last) }}</span>
      </div>
    </div>
    <p v-else class="grid h-36 place-items-center text-sm text-muted-foreground sm:h-40">所选时段暂无响应耗时</p>
  </Card>
</template>
