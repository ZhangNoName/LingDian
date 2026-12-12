<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MerchantAnalytics } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { ComparisonChart, type ComparisonRow } from '@lingdian/console-ui/chart'
import { BarChart3, ChevronRight } from '@lingdian/icons/web'
import TableAction from '@/components/table/TableAction.vue'
import { useAnalyticsLocale } from './locale'
import { average, receiptTarget, type AnalysisView } from './model'

const props = defineProps<{ view: AnalysisView; data: MerchantAnalytics }>()
const { t, number, money } = useAnalyticsLocale()
const groups = ['materials', 'suppliers'] as const
const group = ref<(typeof groups)[number]>('materials')
const title = computed(() => t(props.view === 'sales' ? 'productRank' : 'purchaseRank'))

type RankRow = ComparisonRow & { to?: ReturnType<typeof receiptTarget> }
const amount = (value: number) => ({ value, display: money(value) })
const rows = computed<RankRow[]>(() => {
  const { data, view } = props
  if (view === 'sales') {
    return data.products.slice(0, 10).map(row => ({
      name: row.productName,
      detail: [row.skuName, `${t('quantity')} ${number(row.quantity)}`].filter(Boolean).join(' · '),
      ...amount(row.amountCents),
    }))
  }
  if (group.value === 'suppliers') {
    return data.suppliers.slice(0, 10).map(row => ({
      name: row.supplierName,
      detail: `${t('receiptCount')} ${number(row.receiptCount)}`,
      ...amount(row.costCents),
      to: receiptTarget(data, { supplierId: row.supplierId }),
    }))
  }
  return data.materials.slice(0, 10).map(row => ({
    name: row.itemName,
    detail: `${number(row.quantity)} ${row.unit} · ${t('averagePrice')} ${money(average(row.costCents, row.quantity))}`,
    ...amount(row.costCents),
    to: receiptTarget(data, { itemId: row.itemId }),
  }))
})
</script>

<template>
  <Card class="min-w-0 gap-0 p-0">
    <header class="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
      <h2 class="flex items-baseline gap-2 font-semibold">
        {{ title }}
        <span class="whitespace-nowrap text-xs font-normal text-muted-foreground">{{ t('top') }}</span>
      </h2>
      <div v-if="view === 'purchases'" class="flex gap-1" role="group" :aria-label="title">
        <Button v-for="key in groups" :key="key" type="button" variant="ghost" size="sm"
          class="px-2 aria-pressed:bg-accent aria-pressed:text-primary"
          :aria-pressed="group === key" @click="group = key">
          {{ t(key) }}
        </Button>
      </div>
    </header>
    <div v-if="rows.length" :key="view + group" role="region" :aria-label="title" :tabindex="rows.length > 4 ? 0 : undefined"
      class="min-h-0 max-h-72 overflow-y-auto px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
      <ComparisonChart :rows="rows" :label="title" rank>
        <template v-if="view === 'purchases'" #action="{ index }">
          <TableAction :to="rows[index].to" :icon="ChevronRight" :label="t('details')" class="self-center"
            :aria-label="`${t('details')} · ${rows[index].name}`" />
        </template>
      </ComparisonChart>
    </div>
    <div v-else class="flex min-h-44 flex-1 flex-col items-center justify-center gap-3 p-5 text-center text-sm text-muted-foreground">
      <BarChart3 aria-hidden="true" class="size-7 opacity-60" />
      {{ t(view === 'sales' ? 'emptySales' : 'emptyReceipts') }}
    </div>
  </Card>
</template>
