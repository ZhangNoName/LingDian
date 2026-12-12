<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AnalyticsDay } from '@lingdian/contracts'
import { Card } from '@lingdian/console-ui/card'
import { Disclosure } from '@lingdian/console-ui/collapsible'
import { Table } from '@lingdian/console-ui/table'
import { ClipboardList, FileText, History } from '@lingdian/icons/web'
import TableAction from '@/components/table/TableAction.vue'
import TablePagination from '@/components/table/TablePagination.vue'
import { periodFromDates } from '@/views/warehouse/activity-state'
import { useAnalyticsLocale } from './locale'
import { average, metrics, metricValue, receiptTarget, type AnalysisView } from './model'

const props = defineProps<{ view: AnalysisView; days: AnalyticsDay[] }>()
const { t, format, percent } = useAnalyticsLocale()
const page = ref(1)
const pageSize = ref(10)
const pages = computed(() => Math.max(1, Math.ceil(props.days.length / pageSize.value)))
const descending = computed(() => [...props.days].sort((a, b) => b.date.localeCompare(a.date)))
const visible = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return descending.value.slice(start, start + pageSize.value).map(day => ({
    day,
    period: periodFromDates(day.date, day.date),
  }))
})
watch([() => props.days, () => props.view, pageSize], () => { page.value = 1 })
</script>

<template>
  <Card class="min-w-0 gap-0 p-0">
    <Disclosure class="min-w-0" trigger-class="px-4 py-3 text-base font-semibold sm:px-5">
      <template #label>{{ t('daily') }}</template>
      <Table :key="`${view}-${page}-${pageSize}`" :aria-label="t('daily')" class="text-end tabular-nums" container-class="border-t">
        <thead>
          <tr>
            <th scope="col" class="sm:sticky sm:start-0 sm:bg-muted">{{ t('date') }}</th>
            <th v-for="key in metrics[view]" :key="key" scope="col" class="text-end">{{ t(key) }}</th>
            <template v-if="view === 'sales'">
              <th scope="col" class="text-end">{{ t('refundedOrders') }}</th>
              <th scope="col" class="text-end">{{ t('conversion') }}</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ day, period } in visible" :key="day.date">
            <th scope="row" class="font-medium sm:sticky sm:start-0 sm:bg-card">
              <div class="flex items-center gap-1">
                <time :datetime="day.date" class="me-1">{{ day.date }}</time>
                <TableAction
                  v-if="view === 'sales'" :icon="ClipboardList" :label="t('orders')"
                  :aria-label="`${t('orders')} ${day.date}`" :to="{ name: 'orders', query: period }"
                />
                <template v-else>
                  <TableAction
                    :icon="FileText" :label="t('receipts')"
                    :aria-label="`${t('receipts')} ${day.date}`" :to="receiptTarget(period)"
                  />
                  <TableAction
                    v-if="day.manualReceipts" :icon="History" :label="t('history')"
                    :aria-label="`${t('history')} ${day.date}`"
                    :to="{ name: 'warehouse', query: { view: 'history', kind: 'RECEIVE', ...period } }"
                  />
                </template>
              </div>
            </th>
            <td v-for="key in metrics[view]" :key="key">{{ format(metricValue(day, key), key) }}</td>
            <template v-if="view === 'sales'">
              <td>{{ format(day.refundedOrders, 'refundedOrders') }}</td>
              <td>{{ percent(average(day.paidOrders, day.totalOrders)) }}</td>
            </template>
          </tr>
        </tbody>
      </Table>
      <TablePagination v-if="days.length > 10" v-model:page="page" v-model:page-size="pageSize" :pages="pages" class="border-t px-4 py-3" />
    </Disclosure>
  </Card>
</template>
