<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import type { MenuContract } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Card } from '@lingdian/console-ui/card'
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@lingdian/console-ui/dialog'
import { ShoppingCart } from '@lingdian/icons/web'
import DataActionButton from '@/components/DataActionButton.vue'
import { merchantStore } from '@/auth/merchant-store'
import { getPosMenu } from '@/services/pos'
import type { OrderDetail } from '@/services/orders'
import { changeQuantity, countItems, menuCards, modes, reconcile, totalCents, type Line, type MenuCard, type Mode } from './cart'
import { displayRows, useDisplaySender } from './display'
import { usePosLocale } from './locale'
import MenuGrid from './MenuGrid.vue'
import VariantDialog from './VariantDialog.vue'
import CartPanel from './CartPanel.vue'
import CheckoutDialog from './CheckoutDialog.vue'

const router = useRouter()
const { t, money } = usePosLocale()
const storeId = merchantStore.selectedId.value
const menu = shallowRef<MenuContract>()
const loading = ref(false)
const error = ref(false)
const notice = ref<'limit' | 'updated'>()
const cards = computed(() => menu.value ? menuCards(menu.value) : [])
const available = computed(() => menu.value ? modes(menu.value.store) : [])
const mode = ref<Mode>('dine_in')
const lines = shallowRef<Line[]>([])
const invalid = shallowRef(new Set<string>())
const variant = shallowRef<MenuCard>()
const checkout = ref(false)
const locked = ref(false)
const order = shallowRef<OrderDetail>()
const qr = ref('')
const compact = useMediaQuery('(max-width: 63.99rem), (max-height: 32rem)')
const drawer = ref(false)
const disabled = computed(() => loading.value || error.value || !available.value.length || !!order.value)
const cartProps = computed(() => ({
  lines: lines.value, invalid: invalid.value, modes: available.value, disabled: disabled.value,
}))
const { state: screen, openDisplay } = useDisplaySender(computed(() => ({
  store: menu.value?.store.name ?? '',
  mode: mode.value,
  rows: displayRows(lines.value),
  status: order.value?.status,
  pickupCode: order.value?.pickup_code,
  qr: order.value?.status === 'PENDING_PAYMENT' ? qr.value : undefined,
})))
let trigger: HTMLElement | undefined

async function load() {
  if (loading.value || locked.value) return
  loading.value = true
  error.value = false
  notice.value = undefined
  try {
    const result = await getPosMenu()
    if (result.store.id !== storeId) throw new Error('Unexpected store')
    menu.value = result
    if (!available.value.includes(mode.value)) mode.value = available.value[0] ?? 'dine_in'
    const next = reconcile(lines.value, cards.value)
    if (lines.value.length && JSON.stringify(lines.value) !== JSON.stringify(next.lines)) notice.value = 'updated'
    lines.value = next.lines
    invalid.value = next.invalid
  } catch {
    error.value = true
  } finally { loading.value = false }
}

function change(line: Line, delta: 1 | -1) {
  if (locked.value || checkout.value || (delta > 0 && disabled.value)) return
  notice.value = undefined
  const existing = lines.value.find(l => l.key === line.key)
  if (delta > 0 && ((!existing && lines.value.length >= 100) || existing?.item.quantity === 99)) {
    notice.value = 'limit'
    return
  }
  lines.value = changeQuantity(lines.value, line, delta)
  if (delta < 0 && existing?.item.quantity === 1 && invalid.value.has(line.key)) {
    invalid.value = new Set([...invalid.value].filter(key => key !== line.key))
  }
}

function select(card: MenuCard, target: HTMLElement) {
  if (disabled.value) return
  if (card.quick) return change(card.quick, 1)
  trigger = target
  variant.value = card
}

function startCheckout(target: HTMLElement) {
  if (disabled.value || !lines.value.length || invalid.value.size) return
  trigger = target
  checkout.value = true
}

function closeDialog() {
  variant.value = undefined
  checkout.value = false
  const previous = trigger
  trigger = undefined
  void nextTick(() => previous?.focus({ preventScroll: true }))
}

function clear() {
  lines.value = []
  invalid.value = new Set()
  notice.value = undefined
  drawer.value = false
}

function finish() {
  order.value = undefined
  qr.value = ''
  closeDialog()
  clear()
}

function hasDraft() { return !!lines.value.length && !order.value }
onBeforeRouteLeave(to => to.name === 'login' || (!locked.value && (!hasDraft() || window.confirm(t('leave')))))
useEventListener(window, 'beforeunload', event => {
  if (hasDraft() || locked.value) { event.preventDefault(); event.returnValue = true }
})
onMounted(load)
</script>

<template>
  <ContentSkeleton v-if="!menu && !error" :label="t('loading')" layout="cards" />
  <div v-else-if="!menu" class="flex items-center gap-2" role="alert">
    {{ t('loadFailed') }}
    <DataActionButton action="refresh" :label="t('refresh')" @click="load" />
  </div>
  <section v-else class="flex h-full min-h-64 min-w-0 flex-col gap-3">
    <p v-if="screen === 'failed'" role="alert" class="text-sm text-destructive">{{ t('blocked') }}</p>
    <p v-if="error || !available.length || notice" role="status" class="text-sm font-medium text-status-warning-ink">
      {{ error ? t('loadFailed') : !available.length ? t('closed') : notice && t(notice) }}
    </p>
    <div class="flex min-h-0 flex-1 gap-5">
      <MenuGrid :cards="cards" :categories="menu.categories" :lines="lines" :screen="screen" :disabled="disabled"
        :refreshing="loading" @display="openDisplay(router.resolve({ name: 'pos-display' }).href)" @refresh="load" @select="select" />
      <Card v-if="!compact" class="w-[clamp(19rem,26vw,25rem)] shrink-0 gap-0 p-0">
        <CartPanel v-bind="cartProps" v-model="mode" @change="change" @clear="clear" @checkout="startCheckout" />
      </Card>
    </div>
    <Dialog v-if="compact" v-model:open="drawer">
      <DialogTrigger as-child>
        <Button class="h-12 w-full justify-between text-base">
          <span class="flex items-center gap-2"><ShoppingCart aria-hidden="true" />{{ t('cart') }} · {{ countItems(lines) }} {{ t('count') }}</span>
          <strong class="tabular-nums">{{ money(totalCents(lines)) }}</strong>
        </Button>
      </DialogTrigger>
      <DialogContent side="right" class="grid max-w-md grid-rows-[auto_minmax(0,1fr)] gap-0 p-0" :aria-describedby="undefined" :close-label="t('close')">
        <DialogTitle class="border-b px-4 py-5">{{ t('cart') }}</DialogTitle>
        <CartPanel v-bind="cartProps" v-model="mode" @change="change" @clear="clear" @checkout="startCheckout" />
      </DialogContent>
    </Dialog>
    <VariantDialog v-if="variant" :card="variant" @close="closeDialog" @add="change($event, 1); closeDialog()" />
    <CheckoutDialog v-if="checkout" :lines="lines" :mode="mode" @order="order = $event" @busy="locked = $event"
      @close="closeDialog" @refresh="closeDialog(); load()" @finished="finish" @qr="qr = $event" />
  </section>
</template>
