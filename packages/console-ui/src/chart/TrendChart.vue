<script setup lang="ts">
import ChartSurface from './ChartSurface.vue'
import { trendOptions, type TrendProps } from './trend'
import type { ChartColors } from './palette'

const props = defineProps<TrendProps>()
const emit = defineEmits<(event: 'inspect' | 'select', index: number) => void>()
const options = (colors: ChartColors, width: number) => trendOptions(props, colors, width)

function choose(action: 'select' | 'inspect', index: number) {
  if (index >= 0 && index < props.labels.length) emit(action, index)
}
</script>

<template>
  <ChartSurface :options="options" :disabled="disabled" :selected="selected" :load-error="loadError ?? '图表加载失败'" role="img"
    @inspect="choose('inspect', $event)" @select="choose('select', $event)" />
</template>
