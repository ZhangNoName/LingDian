<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button, IconButton } from '@lingdian/console-ui/button'
import { Dialog, DialogContent, DialogTitle } from '@lingdian/console-ui/dialog'
import { Minus, Plus, ShoppingCart, Trash2 } from '@lingdian/icons/web'
import { countItems, totalCents, type Line, type Mode } from './cart'
import { usePosLocale } from './locale'

const props = defineProps<{ lines: Line[]; invalid: Set<string>; modes: Mode[]; disabled: boolean }>()
const mode = defineModel<Mode>({ required: true })
const emit = defineEmits<{ change: [line: Line, delta: 1 | -1]; clear: []; checkout: [target: HTMLElement] }>()
const { t, money } = usePosLocale()
const clearing = ref(false)
const items = ref<HTMLElement>()
watch(() => props.lines[0]?.key, () => { if (items.value) items.value.scrollTop = 0 }, { flush: 'post' })
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex shrink-0 items-center justify-between gap-2 border-b p-3">
      <div class="flex gap-1">
        <Button v-for="value in modes" :key="value" class="h-10" :aria-pressed="mode === value"
          :variant="mode === value ? 'default' : 'ghost'" @click="mode = value">{{ t(value) }}</Button>
      </div>
      <Button variant="ghost" :disabled="!lines.length" class="text-muted-foreground" @click="clearing = true">
        <Trash2 aria-hidden="true" />{{ t('clear') }}
      </Button>
    </div>
    <ul ref="items" class="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain px-4" :aria-label="t('cart')">
      <li v-if="!lines.length" class="grid h-full place-content-center justify-items-center gap-3 py-3 text-sm text-muted-foreground">
        <ShoppingCart class="size-8" aria-hidden="true" />{{ t('cartEmpty') }}
      </li>
      <li v-for="line in lines" :key="line.key" class="grid gap-2 py-3">
        <div class="flex items-start justify-between gap-3">
          <span class="min-w-0 font-semibold wrap-anywhere">{{ line.name }}</span>
          <strong class="shrink-0 tabular-nums">{{ money(line.cents * line.item.quantity) }}</strong>
        </div>
        <p v-if="invalid.has(line.key)" class="text-sm text-destructive">{{ t('invalid') }}</p>
        <p v-else class="text-sm text-muted-foreground wrap-anywhere">{{ line.detail }}</p>
        <div class="flex items-center justify-between gap-2 tabular-nums">
          <span class="text-sm text-muted-foreground">{{ money(line.cents) }}</span>
          <div class="flex items-center">
            <IconButton variant="outline" size="icon-lg" :icon="line.item.quantity === 1 ? Trash2 : Minus"
              :label="t('minus') + ' ' + line.name + ' ' + line.detail" @click="emit('change', line, -1)" />
            <span class="w-11 text-center font-semibold">{{ line.item.quantity }}</span>
            <IconButton variant="outline" size="icon-lg" :icon="Plus" :label="t('plus') + ' ' + line.name + ' ' + line.detail"
              :disabled="disabled || line.item.quantity >= 99 || invalid.has(line.key)" @click="emit('change', line, 1)" />
          </div>
        </div>
      </li>
    </ul>
    <div class="grid shrink-0 gap-3 border-t p-4">
      <div class="flex flex-wrap items-center justify-between" aria-live="polite">
        <span>{{ t('total') }} · {{ countItems(lines) }} {{ t('count') }}</span>
        <strong class="text-2xl tabular-nums">{{ money(totalCents(lines)) }}</strong>
      </div>
      <Button class="h-12 w-full text-base" :disabled="!lines.length || disabled || !!invalid.size" @click="emit('checkout', $event.currentTarget as HTMLElement)">
        {{ t('checkout') }}
      </Button>
    </div>
    <Dialog v-model:open="clearing">
      <DialogContent class="max-w-sm" :close-label="t('close')" :aria-describedby="undefined">
        <DialogTitle class="pe-10">{{ t('clearConfirm') }}</DialogTitle>
        <div class="mt-3 flex justify-end gap-3">
          <Button variant="outline" @click="clearing = false">{{ t('back') }}</Button>
          <Button variant="destructive" @click="clearing = false; emit('clear')">{{ t('clear') }}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>
</template>
