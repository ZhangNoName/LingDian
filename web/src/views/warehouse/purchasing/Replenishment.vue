<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { readMerchantViewData } from '@/lib/merchant-view-data'
import FilterToggle from '@/components/FilterToggle.vue'
import ListToolbar from '@/components/table/ListToolbar.vue'
import DataActionButton from '@/components/DataActionButton.vue'
import TablePagination from '@/components/table/TablePagination.vue'
import { PackagePlus } from '@lingdian/icons/web'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ReplenishmentSnapshot, ReplenishmentRow } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Input } from '@lingdian/console-ui/input'
import { SearchSelectField } from '@lingdian/console-ui/select'
import { replenishmentSnapshot } from '@/services/purchasing'
import { downloadCsv } from '../report'
import AnalysisTable from './AnalysisTable.vue'
import { errorKey, usePurchasingLocale, type Key } from './locale'
import { replenishmentState } from './replenishment-state'
const props = defineProps<{ storeId: string; storeName: string }>(),
  emit = defineEmits<{ create: [ReplenishmentRow]; pending: [string] }>(),
  route = useRoute(),
  router = useRouter(),
  { t, number } = usePurchasingLocale()
const state = computed(() => replenishmentState(route.query)),
  applied = computed(() => state.value.keyword),
  subset = computed({
    get: () => state.value.subset,
    set: (value: string) => {
      void router.push({ query: { ...route.query, replenishmentSubset: value } })
    },
  }),
  keyword = ref(''),
  snapshot = ref<ReplenishmentSnapshot>(),
  loading = ref(true),
  error = ref<Key>(),
  filtersOpen = ref(false),
  pageSize = ref(20),
  page = ref(1)
const dirty = computed(() => keyword.value.trim() !== applied.value),
  rows = computed(() =>
    (snapshot.value?.rows ?? [])
      .filter(
        (row) =>
          subset.value === 'ALL' ||
          (subset.value === 'NEEDED' ? row.recommendedQuantity > 0 : row.shortage > 0 && row.recommendedQuantity === 0),
      )
      .sort((a, b) => b.recommendedQuantity - a.recommendedQuantity || a.code.localeCompare(b.code)),
  ),
  pages = computed(() => Math.max(1, Math.ceil(rows.value.length / pageSize.value)))
const display = computed(() =>
  rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value).map((row) => ({
    key: row.id,
    title: row.name,
    subtitle: `${row.code} · ${t('available')} ${number(row.availableQuantity ?? row.quantity)} / ${t('threshold')} ${number(row.reorderPoint)} ${row.unit} · ${t('onOrderCount')} ${row.pendingOrderCount}`,
    quantity: `${number(row.recommendedQuantity)} ${row.unit}`,
    value: `${number(row.pendingQuantity)} ${row.unit}`,
    action: row.id,
    actionLabel: t('createFromPlan'),
    actionIcon: PackagePlus,
    disabled: row.recommendedQuantity <= 0,
    secondaryAction: row.pendingOrderCount > 0 ? row.id : undefined,
    secondaryLabel: t('viewPending'),
  })),
)
let sequence = 0
async function load(refresh = true) {
  const current = ++sequence
  loading.value = true
  error.value = undefined
  page.value = 1
  try {
    const store = props.storeId
    const filter = { keyword: applied.value, itemId: state.value.itemId || undefined }
    const result = await readMerchantViewData(['replenishment', store, filter], () => replenishmentSnapshot(store, filter), refresh)
    if (current === sequence) snapshot.value = result
  } catch (e) {
    if (current === sequence) error.value = errorKey(e) === 'saveFailed' ? 'failed' : errorKey(e)
  } finally {
    if (current === sequence) loading.value = false
  }
}
watch(
  () => [props.storeId, applied.value, state.value.itemId],
  () => {
    keyword.value = applied.value
    void load(false)
  },
  { immediate: true },
)
watch(subset, () => {
  page.value = 1
})
async function apply() {
  if (keyword.value.trim() === applied.value) await load()
  else await router.push({ query: { ...route.query, replenishmentKeyword: keyword.value.trim() || undefined } })
}
function reset() {
  keyword.value = ''
  page.value = 1
  if (applied.value || state.value.itemId || subset.value !== 'NEEDED') {
    void router.push({ query: { ...route.query, replenishmentKeyword: undefined, replenishmentItemId: undefined, replenishmentSubset: undefined } })
  } else void load()
}
function create(id: string) {
  const row = snapshot.value?.rows.find((row) => row.id === id)
  if (row && row.recommendedQuantity > 0) emit('create', row)
}
function exportSnapshot() {
  if (!snapshot.value || loading.value || error.value || dirty.value) return
  const data: (string | number)[][] = [
    [props.storeName, props.storeId],
    [t('generatedAt'), snapshot.value.generatedAt],
    [t('selectedMaterial'), state.value.itemId || t('allMaterials')],
    [
      t('search'),
      applied.value,
      t('status'),
      t(subset.value === 'NEEDED' ? 'needed' : subset.value === 'COVERED' ? 'covered' : 'allMaterials'),
    ],
    [
      t('code'),
      t('material'),
      t('available'),
      t('threshold'),
      t('shortage'),
      t('pending'),
      t('onOrderCount'),
      t('suggested'),
    ],
  ]
  for (const row of rows.value)
    data.push([
      row.code,
      `${row.name} (${row.unit})`,
      row.availableQuantity ?? row.quantity,
      row.reorderPoint,
      row.shortage,
      row.pendingQuantity,
      row.pendingOrderCount,
      row.recommendedQuantity,
    ])
  downloadCsv(`replenishment-${new Date().toISOString().slice(0, 10)}.csv`, data)
}
onBeforeUnmount(() => {
  sequence++
})
</script>
<template>
  <section class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
    <form
      id="replenishment-filters"
      :data-filter-open="filtersOpen"
      class="replenishment-filters flex flex-wrap items-end gap-3"
      @submit.prevent="apply"
    >
      <label class="grow">
        {{ t('materialSearch') }}
        <Input v-model="keyword" type="search" maxlength="120" />
      </label>
      <label>
        {{ t('status') }}
        <SearchSelectField
          v-model="subset"
          :aria-label="t('status')"
          :options="[
            { value: 'NEEDED', label: t('needed') },
            { value: 'COVERED', label: t('covered') },
            { value: 'ALL', label: t('allMaterials') },
          ]"
        />
      </label>
    </form>
    <ListToolbar>
      <template #left>
        <FilterToggle v-model="filtersOpen" controls="replenishment-filters" class="sm:hidden">{{ t('filters') }}</FilterToggle>
      </template>
      <DataActionButton action="export" :label="t('exportSnapshot')" :disabled="loading || dirty || !!error || !rows.length" @click="exportSnapshot" />
      <DataActionButton action="refresh" :label="t('refresh')" :disabled="loading || dirty" @click="load()" />
      <Button type="submit" form="replenishment-filters" variant="outline" :disabled="loading">{{ t('find') }}</Button>
      <Button type="button" variant="ghost" :disabled="loading" @click="reset">{{ t('reset') }}</Button>
    </ListToolbar>
    <p v-if="dirty" role="status" class="text-sm text-amber-800">{{ t('dirty') }}</p>
    <div v-if="state.itemId" class="flex flex-wrap items-center justify-between gap-2 border p-3 text-sm">
      <p>
        {{ t('selectedMaterial') }}:
        {{ !loading && !error ? (snapshot?.rows[0]?.name ?? t('unavailableMaterial')) : '…' }}
      </p>
      <Button
        size="sm"
        variant="ghost"
        @click="router.push({ query: { ...route.query, replenishmentItemId: undefined } })"
        >{{ t('clearFocus') }}</Button
      >
    </div>
    <ContentSkeleton v-if="loading" :label="t('loading')" />
    <div v-else-if="error" role="alert">
      <p class="error">{{ t(error) }}</p>
      <DataActionButton action="refresh" :label="t('refresh')" @click="load()" />
    </div>
    <template v-else-if="snapshot && !dirty">
      <dl class="grid grid-cols-2 divide-x border">
        <div class="p-3">
          <dt class="help">{{ t('needed') }}</dt>
          <dd class="mt-2 text-lg font-semibold">{{ number(snapshot.summary.neededCount) }}</dd>
        </div>
        <div class="p-3">
          <dt class="help">{{ t('covered') }}</dt>
          <dd class="mt-2 text-lg font-semibold">{{ number(snapshot.summary.coveredCount) }}</dd>
        </div>
      </dl>
      <p v-if="!rows.length && subset === 'NEEDED'" class="help py-6 text-center">{{ t('noExtraNeed') }}</p>
      <AnalysisTable
        v-else
        :rows="display"
        :title-heading="t('material')"
        :quantity-heading="t('suggested')"
        :value-heading="t('pending')"
        @action="create"
        @secondary="$emit('pending', $event)"
      />
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{{ rows.length }} {{ t('records') }}</span>
        <div class="flex gap-2">
          <TablePagination
            :page="page"
            :page-size="pageSize"
            @update:page-size="pageSize = $event; page = 1"
            :pages="pages"
            @update:page="page = $event"
          />
        </div>
      </div>
    </template>
  </section>
</template>
<style scoped src="./purchasing.css"></style>
<style scoped>
</style>
