<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { Dialog, DialogContent, DialogTitle } from '@lingdian/console-ui/dialog'
import { selectionGroupsForSku } from '@lingdian/contracts'
import { defaults, makeLine, maximum, minimum, type Group, type Line, type MenuCard } from './cart'
import { usePosLocale } from './locale'

const props = defineProps<{ card: MenuCard }>()
const emit = defineEmits<{ add: [line: Line]; close: [] }>()
const { t, money } = usePosLocale()
const sku = shallowRef(props.card.first)
const groups = computed(() => selectionGroupsForSku(props.card.product, sku.value.id))
const picks = ref(defaults(groups.value))
const line = computed(() => makeLine(props.card.product, sku.value, picks.value))

function selectVariant(next: typeof sku.value) {
  if (next === sku.value) return
  sku.value = next
  const initial = defaults(groups.value)
  for (const [id, selected] of picks.value) if (initial.has(id)) initial.set(id, selected)
  picks.value = initial
}

function isPicked(group: Group, id: string) {
  return picks.value.get(group.id)?.includes(id)
}
function toggle(group: Group, id: string) {
  const values = picks.value.get(group.id) ?? []
  if (values.includes(id)) picks.value.set(group.id, values.filter(v => v !== id))
  else if (maximum(group) === 1) picks.value.set(group.id, [id])
  else if (values.length < maximum(group)) picks.value.set(group.id, [...values, id])
}
</script>

<template>
  <Dialog open @update:open="!$event && emit('close')">
    <DialogContent class="max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0" :aria-describedby="undefined" :close-label="t('close')">
      <DialogTitle class="truncate border-b py-5 ps-5 pe-16">{{ card.product.name }}</DialogTitle>
      <div class="grid min-h-0 gap-6 overflow-y-auto overscroll-contain p-5">
        <fieldset class="min-w-0">
          <legend class="mb-2 font-semibold">{{ t('variant') }}</legend>
          <div class="flex flex-wrap gap-2">
            <Button v-for="option in card.variants" :key="option.id" class="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
              :variant="option.id === sku.id ? 'default' : 'outline'" :aria-pressed="option.id === sku.id" @click="selectVariant(option)">
              {{ option.sku_name }} · {{ money(Math.round(option.price * 100)) }}
            </Button>
          </div>
        </fieldset>
        <fieldset v-for="group in groups" :key="group.id" class="min-w-0">
          <legend class="mb-2 font-semibold">
            {{ group.name }}
            <span class="ms-2 text-sm font-normal text-muted-foreground">{{ t('choose') }} {{ minimum(group) }}<template v-if="maximum(group) !== minimum(group)">–{{ maximum(group) }}</template></span>
          </legend>
          <div class="flex flex-wrap gap-2">
            <Button v-for="option in group.options.filter(o => o.is_active)" :key="option.id"
              class="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
              :variant="isPicked(group, option.id) ? 'default' : 'outline'" :aria-pressed="!!isPicked(group, option.id)"
              :disabled="!maximum(group) || (maximum(group) > 1 && !isPicked(group, option.id) && (picks.get(group.id)?.length ?? 0) >= maximum(group))"
              @click="toggle(group, option.id)">
              {{ option.name }}
              <span v-if="option.price_delta">{{ option.price_delta > 0 ? '+' : '' }}{{ money(Math.round(option.price_delta * 100)) }}</span>
            </Button>
          </div>
        </fieldset>
      </div>
      <div class="border-t p-4">
        <Button class="h-12 w-full text-base" :disabled="!line" @click="line && emit('add', line)">
          {{ line ? t('add') + ' · ' + money(line.cents) : t('required') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
