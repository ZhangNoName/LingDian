<script setup lang="ts">
import { computed, useId } from 'vue'
import { TrendChart as ConsoleTrendChart, type TrendSeries } from '@lingdian/console-ui/chart'
import { RangeInput } from '@lingdian/console-ui/input'
import type { InventoryTrendDay } from '@lingdian/contracts'
import { useTrendLocale } from './locale'

const props = defineProps<{ days: InventoryTrendDay[]; selected: number; unit: string; disabled: boolean }>()
const emit = defineEmits<{ select: [index: number] }>()
const { t, number, day, axis } = useTrendLocale()
const id = useId()
const labels = computed(() => props.days.map(row => day(row.date)))
const series = computed<TrendSeries[]>(() => [
  { name: t('availableClosing'), type: 'line', data: props.days.map(row => row.availableClosing) },
  { name: t('closing'), type: 'line', color: 'muted', dashed: true, data: props.days.map(row => row.closing) },
])

function formatAxis(value: number) {
  return Math.abs(value) < 10000 ? number(value) : axis(value)
}

function tooltip(index: number) {
  const row = props.days[index]
  if (!row) return ''
  if (row.state !== 'RECORDED') return `${row.date}\n${t(row.state)}`
  return [
    row.date,
    `${t('availableClosing')} · ${number(row.availableClosing)} ${props.unit}`,
    `${t('closing')} · ${number(row.closing)} ${props.unit}`,
  ].join('\n')
}

function select(index: number) {
  if (!props.disabled && props.days.length && Number.isFinite(index))
    emit('select', Math.max(0, Math.min(props.days.length - 1, Math.round(index))))
}
</script>

<template>
  <figure class="grid min-w-0 gap-3" :aria-labelledby="id + '-heading'">
    <figcaption class="flex flex-wrap items-center justify-between gap-2">
      <h3 :id="id + '-heading'" class="text-sm font-semibold">{{ t('chart') }}</h3>
      <span class="text-xs text-muted-foreground">{{ unit }}</span>
    </figcaption>
    <div class="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      <span class="inline-flex items-center gap-2">
        <span class="h-0 w-5 border-t-2 border-primary" aria-hidden="true" />{{ t('availableClosing') }}
      </span>
      <span class="inline-flex items-center gap-2">
        <span class="h-0 w-5 border-t-2 border-dashed border-muted-foreground" aria-hidden="true" />{{ t('closing') }}
      </span>
    </div>
    <span :id="id + '-description'" class="sr-only">{{ t('lineHint') }} {{ t('context') }}</span>
    <ConsoleTrendChart
      class="h-[190px] touch-pan-y sm:h-[220px]"
      :aria-label="t('chart') + ' · ' + unit"
      :aria-describedby="id + '-description'"
      :labels="labels"
      :load-error="t('chartError')"
      :series="series"
      :min-interval="0.001"
      :format-axis="formatAxis"
      :tooltip="tooltip"
      :selected="selected"
      :disabled="disabled"
      @select="select"
    />
    <label class="grid gap-2 text-xs text-muted-foreground">
      {{ t('select') }}
      <RangeInput
        :max="Math.max(0, days.length - 1)"
        :aria-label="t('select')"
        :model-value="selected"
        :disabled="disabled"
        :aria-valuetext="tooltip(selected)"
        @update:model-value="select"
      />
    </label>
  </figure>
</template>
