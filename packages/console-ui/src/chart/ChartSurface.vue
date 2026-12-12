<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useElementSize, useMutationObserver, usePreferredDark } from '@vueuse/core'
import type { mountChart } from './engine'
import { chartColors, type ChartColors } from './palette'
import type { ChartOption } from './types'

const props = defineProps<{
  options: (colors: ChartColors, width: number) => ChartOption
  selected?: number
  disabled?: boolean
  loadError?: string
}>()
const emit = defineEmits<(event: 'inspect' | 'select', index: number) => void>()
const host = ref<HTMLElement>()
const { width, height } = useElementSize(host)
const instance = shallowRef<ReturnType<typeof mountChart>>()
const colors = shallowRef<ChartColors>()
const failed = ref(false)
let loading = false
let scheme: string | undefined

function readColors() {
  if (!host.value || !instance.value) return
  const next = getComputedStyle(host.value).colorScheme
  if (scheme === next && colors.value) return
  scheme = next
  colors.value = chartColors(host.value)
}
useMutationObserver(document.documentElement, readColors, { attributes: true, attributeFilter: ['class', 'style'] })
watch(usePreferredDark(), readColors)

async function load() {
  if (loading || instance.value) return
  loading = true
  failed.value = false
  try {
    const { mountChart } = await import('./engine')
    if (!host.value || !width.value || !height.value) return
    instance.value = mountChart(host.value)
    readColors()
  } catch {
    failed.value = true
  } finally {
    loading = false
  }
}
watch([width, height], ([w, h]) => {
  if (!w || !h) return
  if (!instance.value) void load()
  else instance.value.chart.resize({ width: w, height: h, silent: true })
}, { flush: 'post' })

function highlight(index?: number) {
  if (colors.value) instance.value?.select(index, colors.value.muted)
}
watch(() => props.selected, (index, previous) => {
  if (previous !== undefined) instance.value?.chart.dispatchAction({ type: 'downplay', dataIndex: previous })
  highlight(index)
}, { flush: 'post' })
const option = computed(() => {
  if (!colors.value || !width.value || !height.value) return
  return props.options(colors.value, width.value)
})
watch(option, value => {
  if (!value || !instance.value) return
  instance.value.chart.setOption({ animation: false, ...value }, { notMerge: true })
  highlight(props.selected)
}, { flush: 'post' })

function point(event: MouseEvent, action: 'inspect' | 'select') {
  const chart = instance.value?.chart
  if (!chart || props.disabled) return
  const rect = chart.getDom().getBoundingClientRect()
  const pixel = [event.clientX - rect.left, event.clientY - rect.top]
  if (!chart.containPixel({ gridIndex: 0 }, pixel)) return
  const index = chart.convertFromPixel({ xAxisIndex: 0 }, pixel[0]!)
  if (Number.isInteger(index)) emit(action, index)
}
onBeforeUnmount(() => instance.value?.chart.dispose())
</script>

<template>
  <div ref="host" data-slot="chart" class="min-w-0" @pointermove="point($event, 'inspect')"
    @pointerdown="point($event, 'inspect')" @click="point($event, 'select')">
    <span v-if="failed && loadError" class="grid h-full place-items-center text-xs text-muted-foreground" role="status">{{ loadError }}</span>
  </div>
</template>
