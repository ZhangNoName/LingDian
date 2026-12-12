<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { Input } from '@lingdian/console-ui/input'
import { Plus, Monitor } from '@lingdian/icons/web'
import type { MenuContract } from '@lingdian/contracts'
import { productImageSource } from '@/services/product-images'
import { apiUrl } from '@/config/api'
import DataActionButton from '@/components/DataActionButton.vue'
import type { Line, MenuCard } from './cart'
import { usePosLocale } from './locale'

const props = defineProps<{
  cards: MenuCard[]
  categories: MenuContract['categories']
  lines: Line[]
  disabled: boolean
  refreshing: boolean
  screen: 'opening' | 'connected' | 'failed' | 'off'
}>()
const emit = defineEmits<{ select: [card: MenuCard, target: HTMLElement]; refresh: []; display: [] }>()
const { t, money } = usePosLocale()
const keyword = ref('')
const category = ref('')
const grid = ref<HTMLElement>()
const limit = ref(48)
const failedImages = ref(new Set<string>())
const results = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return props.cards.filter(card => (!category.value || card.categoryId === category.value) && card.search.includes(term))
})
const shown = computed(() => results.value.slice(0, limit.value).map(card => ({
  card,
  image: failedImages.value.has(card.product.id) ? '' : productImageSource(card.product.image_url, apiUrl('/'), location.href),
})))
const counts = computed(() => {
  const result = new Map<string, number>()
  for (const line of props.lines) result.set(line.productId, (result.get(line.productId) ?? 0) + line.item.quantity)
  return result
})
watch(() => props.categories, categories => {
  if (!categories.some(c => c.id === category.value)) category.value = ''
  failedImages.value.clear()
})
watch(results, () => {
  limit.value = 48
  if (grid.value) grid.value.scrollTop = 0
})
function more() {
  if (limit.value < results.value.length) limit.value += 48
}
function onScroll() {
  const el = grid.value
  if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 320) more()
}
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
    <div class="flex items-center gap-2">
      <Input v-model="keyword" type="search" class="h-11 min-w-0 flex-1" :placeholder="t('search')" :aria-label="t('search')" />
      <DataActionButton class="size-11" :label="t('refresh')" action="refresh" :disabled="refreshing" @click="emit('refresh')" />
      <Button variant="outline" class="h-11 px-2 sm:px-4" :disabled="screen === 'opening'" @click="emit('display')">
        <Monitor aria-hidden="true" :class="{ 'text-primary': screen === 'connected' }" />
        {{ t(screen === 'connected' ? 'connected' : 'screen') }}
      </Button>
    </div>
    <div class="flex shrink-0 items-center gap-1 overflow-x-auto overscroll-x-contain p-1">
      <Button v-for="option in [{ id: '', name: t('all') }, ...categories]" :key="option.id" size="lg" class="px-4"
        :variant="category === option.id ? 'default' : 'ghost'" :aria-pressed="category === option.id"
        @click="category = option.id">{{ option.name }}</Button>
    </div>
    <div ref="grid" class="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2" @scroll.passive="onScroll">
      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] gap-3 max-sm:grid-cols-2 max-sm:gap-2">
        <Card v-for="{ card, image } in shown" :key="card.product.id"
          class="console-action-card min-h-36 min-w-0 gap-0 p-0" :class="{ 'border-primary/60 bg-accent/30': counts.has(card.product.id), 'opacity-60': disabled }">
          <div v-if="image" class="relative aspect-[16/9] bg-muted">
            <img :src="image"
              class="absolute size-full object-cover" alt="" loading="lazy" decoding="async" @error="failedImages.add(card.product.id)">
          </div>
          <div v-else class="flex min-h-9 items-center px-3 pt-2 pe-14 text-xs text-muted-foreground">
            <span class="truncate">{{ card.product.category }}</span>
          </div>
          <span v-if="counts.has(card.product.id)" class="absolute end-2 top-2 rounded-md bg-primary px-2 py-1 text-sm font-semibold text-primary-foreground">
            × {{ counts.get(card.product.id) }}
          </span>
          <div class="flex flex-1 flex-col justify-between gap-2 p-3">
            <Button variant="ghost" class="console-card-trigger h-auto w-full justify-start p-0 text-start text-base leading-6 font-semibold whitespace-normal wrap-anywhere hover:bg-transparent focus-visible:ring-0"
              :class="{ 'text-lg sm:text-xl': !image }" :disabled="disabled" :aria-haspopup="card.quick ? undefined : 'dialog'" :aria-label="card.product.name + ' ' + t(card.quick ? 'add' : 'choice')"
              @click="emit('select', card, $event.currentTarget as HTMLElement)">
              <span class="line-clamp-2">{{ card.product.name }}</span>
            </Button>
            <div class="flex flex-wrap items-center justify-between gap-1">
              <span class="text-lg font-semibold text-primary tabular-nums">{{ money(card.cents) }}<small v-if="!card.quick" class="text-xs">{{ t('from') }}</small></span>
              <Plus v-if="card.quick" aria-hidden="true" class="size-6 text-primary" />
              <span v-else class="text-xs text-muted-foreground">{{ t('choice') }}</span>
            </div>
          </div>
        </Card>
      </div>
      <p v-if="!results.length" role="status" class="py-16 text-center text-muted-foreground">{{ t('empty') }}</p>
      <Button v-if="results.length > limit" class="mt-2 w-full" variant="outline" @click="more">{{ t('more') }}</Button>
    </div>
  </div>
</template>
