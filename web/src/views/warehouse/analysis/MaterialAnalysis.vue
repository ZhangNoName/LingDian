<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { ComparisonChart, type ComparisonRow } from '@lingdian/console-ui/chart'
import type { InventoryMovementKind } from '@lingdian/contracts'
import { analysisQuantities, type AnalysisRow } from './model'
import { useTrendLocale } from '../trend/locale'
import { useAnalysisLocale } from './locale'
const props = defineProps<{ row: AnalysisRow; disabled: boolean }>(),
  emit = defineEmits<{ history: [InventoryMovementKind]; clear: []; trend: [] }>(),
  { t, number, percent } = useAnalysisLocale()
const { t: tt } = useTrendLocale()
const rows = computed<ComparisonRow[]>(() =>
  analysisQuantities(props.row).map(({ key, value }) => ({
    name: t(key),
    value,
    display: `${number(value)} ${props.row.unit}`,
    color: key === 'lost' ? 'warning' : 'muted',
  })),
)
const heading = ref<HTMLHeadingElement>()
watch(
  () => props.row.itemId,
  async () => {
    await nextTick()
    heading.value?.focus({ preventScroll: true })
    heading.value?.scrollIntoView({ block: 'nearest' })
  },
  { immediate: true },
)
</script>
<template>
  <section aria-labelledby="material-analysis-title" class="grid min-w-0 gap-4 border p-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h3
          ref="heading"
          tabindex="-1"
          id="material-analysis-title"
          class="break-words text-sm font-semibold"
        >
          {{ t('detail') }} · {{ row.name }}
        </h3>
        <p class="mt-1 break-all text-xs text-muted-foreground">{{ row.code }} · {{ row.unit }}</p>
      </div>
      <Button type="button" size="sm" variant="ghost" :disabled="disabled" @click="$emit('clear')">{{
        t('clear')
      }}</Button>
    </div>
    <dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div v-for="key in ['opening', 'closing', 'countDifference'] as const" :key="key">
        <dt class="text-xs text-muted-foreground">{{ t(key) }}</dt>
        <dd class="mt-1 break-words tabular-nums">{{ number(row[key]) }} {{ row.unit }}</dd>
      </div>
      <div>
        <dt class="text-xs text-muted-foreground">{{ t('lossRate') }}</dt>
        <dd class="mt-1 tabular-nums">{{ percent(row.lossRate) }}</dd>
      </div>
    </dl>
    <ComparisonChart :rows="rows" :label="`${t('detail')} · ${row.name}`" />
    <p class="text-xs leading-5 text-muted-foreground">{{ t('comparisonHint') }}</p>
    <div class="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" :disabled="disabled" @click="$emit('trend')">{{
        tt('open')
      }}</Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="disabled || row.issued === 0"
        @click="$emit('history', 'ISSUE')"
        >{{ t('issueRecords') }}</Button
      ><Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="disabled || row.lost === 0"
        @click="$emit('history', 'LOSS')"
        >{{ t('lossRecords') }}</Button
      ><Button
        type="button"
        size="sm"
        variant="outline"
        :disabled="disabled"
        @click="$emit('history', 'COUNT')"
        >{{ t('countRecords') }}</Button
      >
    </div>
  </section>
</template>
