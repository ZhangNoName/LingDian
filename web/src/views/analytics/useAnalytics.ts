import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AnalyticsTotals, MerchantAnalytics } from '@lingdian/contracts'
import { merchantStore } from '@/auth/merchant-store'
import { readMerchantViewData } from '@/lib/merchant-view-data'
import { getMerchantAnalytics } from '@/services/analytics'
import { downloadCsv } from '@/views/warehouse/report'
import { analyticsRows } from './export'
import type { Key } from './locale'
import { preset, totals, validPeriod, type AnalysisView, type Period } from './model'

export function useAnalytics(t: (key: Key) => string) {
  const route = useRoute(), router = useRouter()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const view = computed<AnalysisView>(() => route.query.view === 'purchases' ? 'purchases' : 'sales')
  const applied = ref(preset(30))
  const from = ref(''), to = ref('')
  const dirty = computed(() => from.value !== applied.value.fromDate || to.value !== applied.value.toDate)
  const invalid = ref(false), loading = ref(true), error = ref<Key>()
  const snapshot = shallowRef<{ data: MerchantAnalytics; summary: AnalyticsTotals }>()
  let sequence = 0
  async function load(refresh = true) {
    const request = ++sequence
    const storeId = merchantStore.selectedId.value
    const query = { ...applied.value, timeZone }
    loading.value = true
    error.value = undefined
    snapshot.value = undefined
    try {
      const data = await readMerchantViewData(['analytics', storeId, query], () => getMerchantAnalytics(query), refresh)
      if (request !== sequence) return
      if (data.storeId !== storeId || !data.days.length) throw Error()
      snapshot.value = { data, summary: totals(data.days) }
    } catch (e) {
      if (request === sequence) error.value = e instanceof Error && e.message.endsWith('.tooLarge') ? 'tooLarge' : 'error'
    } finally {
      if (request === sequence) loading.value = false
    }
  }

  function queryFor(section: AnalysisView, period: Period = applied.value) {
    return { ...period, ...(section === 'purchases' ? { view: section } : {}) }
  }
  watch([() => route.query.fromDate, () => route.query.toDate], ([start, end]) => {
    const period = validPeriod(start, end)
    if (!period) {
      void router.replace({ query: queryFor(view.value, preset(30)) })
      return
    }
    applied.value = period
    from.value = period.fromDate
    to.value = period.toDate
    invalid.value = false
    void load(false)
  }, { immediate: true })
  onBeforeUnmount(() => { sequence++ })
  watch([from, to], () => { invalid.value = false })

  function apply(next = validPeriod(from.value, to.value)) {
    if (!next) { invalid.value = true; return }
    from.value = next.fromDate
    to.value = next.toDate
    if (!dirty.value) void load()
    else void router.push({ query: queryFor(view.value, next) })
  }
  function exportSnapshot() {
    if (!snapshot.value || dirty.value || loading.value) return
    const { data } = snapshot.value
    const name = merchantStore.stores.value.find(item => item.id === data.storeId)?.name ?? ''
    downloadCsv(`analytics-${applied.value.fromDate}-${applied.value.toDate}.csv`, analyticsRows(data, name, timeZone, t))
  }
  return { view, from, to, dirty, invalid, loading, error, snapshot, load, queryFor, apply, exportSnapshot }
}
