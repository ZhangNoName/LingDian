<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useFullscreen } from '@vueuse/core'
import { Button } from '@lingdian/console-ui/button'
import { Monitor, Store } from '@lingdian/icons/web'
import { statusLabel } from '../orders/order-presentation'
import { useDisplayReceiver } from './display'
import { usePosLocale } from './locale'

const { t, money, locale } = usePosLocale()
const { isFullscreen, toggle, isSupported } = useFullscreen()
const order = useDisplayReceiver()
const list = ref<HTMLElement>()
const total = computed(() => order.value?.rows.reduce((sum, row) => sum + row.quantity * row.cents, 0) ?? 0)
const paid = computed(() => ['PAID', 'PREPARING', 'READY', 'COMPLETED'].includes(order.value?.status ?? ''))
const label = computed(() => {
  if (paid.value) return t('received')
  const status = order.value?.status
  return status && status !== 'PENDING_PAYMENT' ? statusLabel(status, locale.value) : t('due')
})
watch(() => order.value?.rows, (rows, old) => {
  if (!rows?.length) return
  const index = rows.findIndex((row, i) => row.quantity !== old?.[i]?.quantity || row.name !== old?.[i]?.name)
  if (index >= 0) list.value?.children[index]?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })
</script>

<template>
  <main class="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
    <header class="flex items-center justify-between gap-4 border-b px-[5vw] py-[2.5dvh]">
      <h1 class="flex min-w-0 items-center gap-3 text-xl font-semibold sm:text-3xl">
        <Store class="shrink-0 text-primary" aria-hidden="true" /><span class="truncate">{{ order?.store || t('waiting') }}</span>
      </h1>
      <Button v-if="isSupported" variant="ghost" @click="toggle()">
        <Monitor aria-hidden="true" />{{ t(isFullscreen ? 'exit' : 'fullscreen') }}
      </Button>
    </header>
    <template v-if="order?.rows.length">
      <section class="flex min-h-0 flex-1 flex-wrap items-center gap-x-[3vw] overflow-y-auto overscroll-contain px-[5vw]">
        <div class="min-w-0 basis-72 flex-1 self-start py-[3dvh]">
          <h2 class="text-lg font-medium text-muted-foreground sm:text-2xl">
            {{ t(order.mode) }} · {{ order.status ? statusLabel(order.status, locale) : t('review') }}
          </h2>
          <ul ref="list" class="divide-y">
            <li v-for="(row, i) in order.rows" :key="i" class="flex items-baseline justify-between gap-3 py-[2.5dvh] text-xl font-semibold tabular-nums sm:text-3xl">
              <div class="min-w-0 flex-1 wrap-anywhere">
                {{ row.name }}
                <p class="mt-1 text-base font-normal text-muted-foreground sm:text-xl">{{ row.detail }} · {{ money(row.cents) }}</p>
              </div>
              <span class="text-primary">× {{ row.quantity }}</span>
              <span class="min-w-[5em] text-end">{{ money(row.cents * row.quantity) }}</span>
            </li>
          </ul>
        </div>
        <figure v-if="order.qr" class="sticky top-0 mx-auto bg-background py-2 text-center font-medium">
          <img :src="order.qr" :alt="t('scan')" class="size-[min(18rem,50dvh,72vw)]">
          <figcaption>{{ t('scan') }}</figcaption>
        </figure>
      </section>
      <footer class="flex flex-wrap items-center justify-between gap-2 bg-primary px-[5vw] py-[3dvh] text-xl font-medium text-primary-foreground sm:text-3xl" aria-live="polite">
        <span>{{ label }} <template v-if="order.pickupCode"> · {{ t('pickupCode') }} {{ order.pickupCode }}</template></span>
        <strong class="text-[clamp(2rem,7vw,6rem)] leading-tight tabular-nums">{{ money(total) }}</strong>
      </footer>
    </template>
    <div v-else class="grid flex-1 place-items-center bg-accent/40 text-5xl font-semibold tracking-wide text-primary sm:text-7xl">{{ t('welcome') }}</div>
  </main>
</template>
