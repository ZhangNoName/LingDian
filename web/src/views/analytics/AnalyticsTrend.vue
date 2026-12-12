<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AnalyticsDay, AnalyticsTotals } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { TrendChart as ConsoleTrendChart, type TrendSeries } from '@lingdian/console-ui/chart'
import { isMoney, type AnalysisView } from './model'
import { useAnalyticsLocale } from './locale'

const props = defineProps<{ view: AnalysisView; days: AnalyticsDay[]; summary: AnalyticsTotals }>()
const { t, format, locale, percent, number } = useAnalyticsLocale()
const sales = computed(() => props.view === 'sales')
const choices = computed(() => sales.value
  ? ['totalOrders', 'salesCents', 'paidOrders'] as const
  : ['purchaseCents', 'receiptCount', 'manualReceipts'] as const)
const field = ref<keyof AnalyticsTotals>(sales.value ? 'totalOrders' : props.summary.receiptCount ? 'purchaseCents' : 'manualReceipts')
const selected = ref(0)
const values = computed(() => props.days.map(day => day[field.value]))
const peak = computed(() => Math.max(0, ...values.value))
const current = computed(() => props.days[selected.value])
watch(values, data => { selected.value = Math.max(0, data.lastIndexOf(peak.value)) }, { immediate: true })

const labels = computed(() => props.days.map(day => day.date.slice(5).replace('-', '/')))
const series = computed<TrendSeries[]>(() => [
  { name: t(field.value), type: 'bar', data: values.value },
])
const axis = computed(() => {
  const currency = isMoney(field.value)
  const formatter = new Intl.NumberFormat(locale.value, {
    notation: peak.value >= (currency ? 1000000 : 10000) ? 'compact' : 'standard',
    maximumFractionDigits: currency ? 2 : 1,
  })
  return (value: number) => currency ? '¥' + formatter.format(value / 100) : formatter.format(value)
})

function tooltip(index: number) {
  const day = props.days[index]
  return day ? `${day.date}\n${t(field.value)} · ${format(day[field.value], field.value)}` : ''
}
function onKey(event: KeyboardEvent) {
  const last = props.days.length - 1
  const next: Record<string, number> = {
    ArrowLeft: selected.value - 1, ArrowDown: selected.value - 1, ArrowUp: selected.value + 1,
    ArrowRight: selected.value + 1, Home: 0, End: last, PageUp: selected.value + 7, PageDown: selected.value - 7,
  }
  const index = next[event.key]
  if (index === undefined) return
  event.preventDefault()
  selected.value = Math.max(0, Math.min(last, index))
}
</script>

<template>
  <Card class="min-w-0 gap-0 p-0">
    <header class="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
      <h2 class="font-semibold">{{ t(sales ? 'salesTrend' : 'purchaseTrend') }}</h2>
      <div class="flex flex-wrap gap-1" role="group" :aria-label="t('trendMetric')">
        <Button v-for="key in choices" :key="key" type="button" size="sm" variant="ghost"
          :aria-pressed="key === field" class="px-2 aria-pressed:bg-accent aria-pressed:text-primary"
          @click="field = key">{{ t(key) }}</Button>
      </div>
    </header>
    <div class="px-4 pb-3 pt-4">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span v-if="current" class="inline-flex items-center gap-2">
          <span class="size-2 rounded-sm bg-primary" aria-hidden="true" />
          {{ current.date }} <strong class="text-sm text-foreground">{{ format(current[field], field) }}</strong>
        </span>
        <span v-if="sales" class="flex flex-wrap gap-x-3">
          <span>{{ t('conversion') }} {{ percent(summary.totalOrders ? summary.paidOrders / summary.totalOrders : null) }}</span>
          <span>{{ t('refundedOrders') }} {{ number(summary.refundedOrders) }}</span>
        </span>
      </div>
      <div v-if="peak && current" class="mt-3 cursor-crosshair touch-pan-y rounded focus-visible:outline-2 focus-visible:outline-ring"
        role="slider" tabindex="0" :aria-label="t(field)" :aria-valuemin="1" :aria-valuemax="days.length"
        :aria-valuenow="selected + 1" :aria-valuetext="current.date + ' · ' + format(current[field], field)"
        @keydown="onKey">
        <ConsoleTrendChart class="h-[216px]" :labels="labels" :series="series" :format-axis="axis"
          :tooltip="tooltip" :selected="selected" :load-error="t('chartError')" integer aria-hidden="true"
          @inspect="selected = $event" @select="selected = $event" />
      </div>
      <p v-else class="grid h-56 place-items-center text-sm text-muted-foreground">{{ t('noValue') }}</p>
    </div>
  </Card>
</template>
