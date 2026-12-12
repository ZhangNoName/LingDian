<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { PosOrderInput } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Dialog, DialogContent, DialogTitle } from '@lingdian/console-ui/dialog'
import { Input } from '@lingdian/console-ui/input'
import DataActionButton from '@/components/DataActionButton.vue'
import { MerchantRequestError } from '@/lib/api'
import { getMerchantOrder, updateMerchantOrderStatus, type OrderDetail } from '@/services/orders'
import { quotePosOrder, submitPosOrder } from '@/services/pos'
import WechatNativePayment from '../orders/components/WechatNativePayment.vue'
import { canCollectOrderPayment, statusLabel } from '../orders/order-presentation'
import { confirmedOrder, totalCents, type Line, type Mode } from './cart'
import { usePosLocale } from './locale'

const props = defineProps<{ lines: Line[]; mode: Mode }>()
const emit = defineEmits<{
  close: []; finished: []; refresh: []; qr: [image: string]
  order: [order: OrderDetail]; busy: [value: boolean]
}>()
const order = shallowRef<OrderDetail>()
const locked = ref(false)
const { t, money, locale } = usePosLocale()
const remark = ref('')
const quoted = shallowRef<PosOrderInput>()
const pricing = ref(true)
const failed = ref<'changed' | 'quoteError' | 'uncertain' | 'submitFailed' | 'payFailed'>()
const cash = ref(false)
const wechat = ref(false)
let disposed = false
onBeforeUnmount(() => { disposed = true })
const canConfirmCash = computed(() => !failed.value && order.value?.payment_channel === 'CASH' &&
  order.value.status === 'PENDING_PAYMENT' && order.value.allowed_statuses?.includes('PAID'))
const busy = computed(() => locked.value || wechat.value)
watch(order, value => { if (value) emit('order', value) }, { flush: 'sync' })
watch(busy, value => emit('busy', value), { flush: 'sync' })
const retry = computed(() => failed.value === 'uncertain')
const canExit = computed(() => !busy.value)
const requestId = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('')

async function quote() {
  pricing.value = true
  failed.value = undefined
  try {
    const result = await quotePosOrder({ orderType: props.mode, items: props.lines.map(l => l.item) })
    quoted.value = confirmedOrder(props.lines, props.mode, result, requestId, '')
    if (!quoted.value) failed.value = 'changed'
  } catch {
    failed.value = 'quoteError'
  } finally { pricing.value = false }
}

async function place() {
  if (!quoted.value || busy.value || order.value || (failed.value && !retry.value)) return
  locked.value = true
  try {
    order.value = await submitPosOrder({ ...quoted.value, remark: remark.value.trim() || undefined })
    failed.value = undefined
  } catch (error) {
    const rejected = error instanceof MerchantRequestError && error.status >= 400 && error.status < 500 && error.status !== 408
    failed.value = rejected ? 'submitFailed' : 'uncertain'
  } finally { locked.value = false }
  if (!disposed && order.value) await loadOrder()
}

async function loadOrder(confirmCash = false) {
  if (disposed || !order.value || locked.value || (confirmCash && (!canConfirmCash.value || wechat.value))) return
  cash.value = false
  locked.value = true
  emit('qr', '')
  try {
    order.value = await (confirmCash ? updateMerchantOrderStatus(order.value, 'PAID') : getMerchantOrder(order.value.id))
    failed.value = undefined
  } catch {
    failed.value = 'payFailed'
  } finally { locked.value = false }
}

function paymentStarted() {
  if (order.value) order.value = { ...order.value, payment_channel: 'WECHAT', allowed_statuses: [] }
  cash.value = false
}

function close() {
  if (!canExit.value) return
  if (retry.value && !window.confirm(t('leaveUncertain'))) return
  if (order.value || retry.value) emit('finished')
  else emit('close')
}

onMounted(quote)
</script>

<template>
  <Dialog open @update:open="!$event && close()">
    <DialogContent class="max-w-lg grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0"
      :close-label="t('close')" :close-disabled="!canExit" :aria-describedby="undefined">
      <DialogTitle class="border-b py-5 ps-5 pe-16">
        {{ order ? t('collect') : t('confirm') }} · {{ t(mode) }}
      </DialogTitle>
      <div class="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-5">
        <template v-if="!order">
          <ul class="divide-y">
            <li v-for="line in lines" :key="line.key" class="flex justify-between gap-2 py-2">
              <div class="min-w-0 wrap-anywhere">
                <strong>{{ line.name }} × {{ line.item.quantity }}</strong>
                <p class="text-sm text-muted-foreground">{{ line.detail }}</p>
              </div>
              <span class="tabular-nums">{{ money(line.cents * line.item.quantity) }}</span>
            </li>
          </ul>
          <label class="grid gap-1 text-sm">
            {{ t('remark') }}
            <Input v-model="remark" maxlength="191" :disabled="busy || retry" />
          </label>
          <p v-if="pricing" role="status">{{ t('pricing') }}</p>
        </template>
        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span role="status" class="text-lg font-semibold text-primary">{{ statusLabel(order.status, locale) }}</span>
            <DataActionButton :label="t('reloadOrder')" action="refresh" :disabled="busy" @click="loadOrder()" />
          </div>
          <p class="break-all font-mono text-sm">{{ order.order_no }}</p>
          <p v-if="order.pickup_code" class="text-xl font-semibold">{{ t('pickupCode') }} · {{ order.pickup_code }}</p>
          <WechatNativePayment v-if="canCollectOrderPayment(order) && !cash && !locked && !failed" :order-id="order.id" :disabled="busy"
            @started="paymentStarted" @updated="loadOrder()" @code="emit('qr', $event)" @creating="wechat = $event" />
          <template v-if="cash">
            <p class="font-semibold">{{ t('cashConfirm') }} {{ money(totalCents(lines)) }}</p>
            <div class="flex justify-end gap-2">
              <Button variant="outline" :disabled="busy" @click="cash = false">{{ t('back') }}</Button>
              <Button :disabled="busy || !canConfirmCash" @click="loadOrder(true)">{{ t('cash') }}</Button>
            </div>
          </template>
          <Button v-else-if="canConfirmCash" class="h-11" variant="outline" :disabled="busy" @click="cash = true">{{ t('cash') }}</Button>
          <RouterLink :to="{ name: 'orders', query: { orderId: order.id } }" class="text-sm text-primary underline">{{ t('detail') }}</RouterLink>
          <p v-if="order.status === 'PENDING_PAYMENT'" class="text-sm text-muted-foreground">{{ t('pending') }}</p>
        </template>
        <div v-if="failed" role="alert" class="flex items-center justify-between gap-2 text-sm text-destructive">
          {{ t(failed) }}
          <DataActionButton v-if="!retry && !order" :label="t('refresh')" action="refresh" @click="emit('refresh')" />
          <DataActionButton v-if="retry" :disabled="busy" :label="t('retry')" action="refresh" @click="place" />
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3 border-t p-4">
        <strong class="text-2xl tabular-nums">{{ money(totalCents(lines)) }}</strong>
        <Button v-if="order" class="h-11" :disabled="busy || cash" @click="close">{{ t('next') }}</Button>
        <Button v-else-if="!retry" class="h-11" :disabled="busy || !quoted || !!failed" @click="place">{{ t(locked ? 'sending' : 'submit') }}</Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
