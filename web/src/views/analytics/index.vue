<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { ChartLine, ChevronRight, PackagePlus } from '@lingdian/icons/web'
import DataActionButton from '@/components/DataActionButton.vue'
import MerchantDatePicker from '@/components/MerchantDatePicker.vue'
import { useAnalyticsLocale } from './locale'
import { change, metrics, metricValue, presets, preset, receiptTarget } from './model'
import { useAnalytics } from './useAnalytics'
import AnalyticsTrend from './AnalyticsTrend.vue'
import AnalyticsRank from './AnalyticsRank.vue'
import DailyBreakdown from './DailyBreakdown.vue'

const { t, format, locale, percent } = useAnalyticsLocale()
const { view, from, to, dirty, invalid, loading, error, snapshot, load, queryFor, apply, exportSnapshot } = useAnalytics(t)
const purchasing = computed(() => view.value === 'purchases')
const links = computed(() => {
  if (!snapshot.value) return []
  const { startAt, endAt } = snapshot.value.data
  return purchasing.value ? [
    { label: t('receipts'), to: receiptTarget({ startAt, endAt }) },
    { label: t('history'), to: { name: 'warehouse', query: { view: 'history', kind: 'RECEIVE', startAt, endAt } } },
    { label: t('replenish'), to: { name: 'warehouse', query: { view: 'purchases', purchaseView: 'replenishment' } } },
  ] : [{ label: t('orders'), to: { name: 'orders', query: { startAt, endAt } } }]
})
const cards = computed(() => {
  const report = snapshot.value
  if (!report) return []
  return metrics[view.value].map(key => {
    const value = metricValue(report.summary, key)
    const previous = metricValue(report.data.previous, key)
    return { key, value: format(value, key), previous: format(previous, key), delta: change(value, previous) }
  })
})
const hasActivity = computed(() => {
  const summary = snapshot.value?.summary
  return summary && (purchasing.value ? summary.receiptCount + summary.manualReceipts : summary.totalOrders) > 0
})
</script>

<template>
  <section class="@container grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" :lang="locale">
    <div class="flex flex-wrap items-center justify-between gap-x-4 border-b">
      <nav class="flex gap-6" :aria-label="t('views')">
        <RouterLink v-for="tab in (['sales', 'purchases'] as const)" :key="tab"
          :to="{ name: 'analytics', query: queryFor(tab) }" :aria-current="tab === view ? 'page' : 'false'"
          class="inline-flex min-h-11 items-center gap-2 border-b-2 px-1 text-sm font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          :class="tab === view ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'">
          <component :is="tab === 'sales' ? ChartLine : PackagePlus" aria-hidden="true" class="size-4" />{{ t(tab) }}
        </RouterLink>
      </nav>
      <div class="flex flex-wrap items-center gap-x-4">
        <RouterLink v-for="link in links" :key="link.label" :to="link.to"
          class="inline-flex min-h-10 items-center gap-1 text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">
          {{ link.label }}<ChevronRight class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
      </div>
    </div>

    <form class="flex flex-wrap items-end gap-x-3 gap-y-2" @submit.prevent="apply()">
      <MerchantDatePicker v-model="from" v-model:end="to" :label="t('range')" :maximum-days="366" required range />
      <div class="flex flex-wrap items-center gap-1" role="group" :aria-label="t('range')">
        <Button v-for="days in presets" :key="days" variant="ghost" type="button" class="px-2.5"
          :aria-pressed="!dirty && from === preset(days).fromDate && to === preset(days).toDate"
          :disabled="loading" @click="apply(preset(days))">{{ t(days) }}</Button>
      </div>
      <div class="flex items-center gap-2">
        <Button type="submit" :disabled="loading">{{ t('query') }}</Button>
        <DataActionButton action="refresh" :label="t('refresh')" :disabled="loading || dirty" @click="load()" />
        <DataActionButton action="export" :label="t('export')" :disabled="!snapshot || dirty || loading" @click="exportSnapshot" />
      </div>
    </form>
    <p v-if="invalid" role="alert" class="text-sm text-destructive">{{ t('invalid') }}</p>
    <ContentSkeleton v-if="loading" :label="t('loading')" layout="dashboard" />
    <Card v-else-if="error" role="alert" class="items-start gap-3 p-5 text-sm">
      {{ t(error) }}<DataActionButton action="refresh" :label="t('retry')" @click="load()" />
    </Card>
    <template v-else-if="snapshot">
      <dl class="grid grid-cols-2 gap-3 @min-[44rem]:grid-cols-4">
        <Card v-for="(metric, index) in cards" :key="metric.key" class="min-w-0 justify-between gap-2 p-3 @min-[44rem]:p-4">
          <dt class="text-sm text-muted-foreground">{{ t(metric.key) }}</dt>
          <dd class="wrap-anywhere text-xl font-semibold tracking-tight tabular-nums @min-[44rem]:text-2xl" :class="{ 'text-primary': !index }">{{ metric.value }}</dd>
          <dd class="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground tabular-nums">
            <span class="wrap-anywhere">{{ t('previous') }} {{ metric.previous }}</span>
            <span v-if="metric.delta !== null" class="font-medium text-foreground">{{ percent(metric.delta, true) }}</span>
          </dd>
        </Card>
      </dl>
      <template v-if="hasActivity">
        <div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 @min-[50rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <AnalyticsTrend :key="view" :view="view" :days="snapshot.data.days" :summary="snapshot.summary" />
          <AnalyticsRank :key="view" :view="view" :data="snapshot.data" />
        </div>
        <DailyBreakdown :key="view" :view="view" :days="snapshot.data.days" />
      </template>
      <Card v-else class="items-center justify-center gap-3 py-12 text-center text-sm text-muted-foreground">
        <component :is="purchasing ? PackagePlus : ChartLine" class="size-7" aria-hidden="true" />
        {{ t(purchasing ? 'emptyPurchase' : 'emptyOrders') }}
        <Button v-if="purchasing" variant="outline" as-child class="text-foreground">
          <RouterLink :to="{ name: 'warehouse', query: { view: 'purchases' } }">{{ t('purchaseOrders') }}</RouterLink>
        </Button>
      </Card>
    </template>
  </section>
</template>

<style scoped>
button[aria-pressed="true"] {
  background: var(--accent);
  color: var(--primary);
}
</style>
