<script setup lang="ts">
import Skeleton from './Skeleton.vue'

withDefaults(defineProps<{
  label: string
  layout?: 'list' | 'cards' | 'form' | 'detail' | 'dashboard' | 'chart'
  count?: number
}>(), { layout: 'list', count: 4 })
</script>

<template>
  <div data-slot="content-skeleton" :data-layout="layout" role="status" class="min-w-0">
    <span class="sr-only">{{ label }}</span>
    <div v-if="layout === 'list'" class="overflow-hidden rounded-lg border bg-card" aria-hidden="true">
      <div v-for="row in count" :key="row" class="grid min-h-14 grid-cols-[2fr_1fr] items-center gap-4 border-b px-4 last:border-b-0 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div class="grid gap-2">
          <Skeleton class="h-3 w-3/4 max-w-48" />
          <Skeleton class="h-2.5 w-1/2 max-w-32 md:hidden" />
        </div>
        <Skeleton class="hidden h-3 w-3/5 md:block" />
        <Skeleton class="hidden h-3 w-2/3 md:block" />
        <Skeleton class="h-4 w-3/4 max-w-16 justify-self-end" />
      </div>
    </div>
    <div v-else-if="layout === 'form'" class="grid gap-4" aria-hidden="true">
      <div v-for="field in count" :key="field" class="grid gap-2">
        <Skeleton class="h-3 w-24 max-w-full" />
        <Skeleton class="h-9 w-full" />
      </div>
    </div>
    <div v-else-if="layout === 'detail'" class="grid gap-3" aria-hidden="true">
      <div v-for="section in count" :key="section" class="grid gap-3 rounded-lg border bg-card p-4">
        <Skeleton class="h-4 w-1/3 max-w-36" />
        <Skeleton class="h-3 w-4/5" />
        <Skeleton class="h-3 w-3/5" />
      </div>
    </div>
    <div v-else class="grid gap-3" aria-hidden="true">
      <div v-if="layout !== 'chart'" class="grid grid-cols-2 gap-3" :class="layout === 'dashboard' && 'lg:grid-cols-4'">
        <div v-for="card in count" :key="card" class="grid gap-2 rounded-lg border bg-card p-3 sm:p-4">
          <Skeleton class="h-3 w-2/3" />
          <Skeleton class="h-6 w-1/2" />
        </div>
      </div>
      <div v-if="layout === 'chart' || layout === 'dashboard'" class="grid gap-3" :class="layout === 'dashboard' && 'lg:grid-cols-2'">
        <div v-for="chart in layout === 'dashboard' ? 2 : 1" :key="chart" class="grid gap-4 rounded-lg border bg-card p-4">
          <Skeleton class="h-4 w-32 max-w-full" />
          <Skeleton class="h-36 w-full" />
        </div>
      </div>
    </div>
  </div>
</template>
