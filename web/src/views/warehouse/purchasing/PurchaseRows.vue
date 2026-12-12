<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import type { PurchaseRecord, SupplierRecord } from '@lingdian/contracts'
import { Badge, type BadgeVariants } from '@lingdian/console-ui/badge'
import { Table } from '@lingdian/console-ui/table'
import { EyeIcon, Pencil } from '@lingdian/icons/web'
import TableAction from '@/components/table/TableAction.vue'
import { usePurchasingLocale } from './locale'

defineProps<{
  showOrders: boolean
  orders: PurchaseRecord[]
  suppliers: SupplierRecord[]
  total: number
  pending: boolean
  disabled: boolean
  outstanding: (order: PurchaseRecord) => string
}>()
const emit = defineEmits<{ open: [id: string]; edit: [record: SupplierRecord] }>()
const { t, date, money } = usePurchasingLocale()
const desktop = useMediaQuery('(min-width: 48rem)')
const statusVariants = {
  OPEN: 'info',
  PARTIAL: 'warning',
  RECEIVED: 'success',
  CANCELLED: 'secondary',
} satisfies Record<PurchaseRecord['status'], BadgeVariants['variant']>
</script>

<template>
  <p v-if="!total" class="help py-8 text-center">{{ t('empty') }}</p>
  <template v-else-if="showOrders">
    <Table v-if="desktop" framed tabindex="0" :aria-label="t('orders')" class="border-collapse text-start">
      <thead>
        <tr>
          <th>{{ t('orderNo') }}</th>
          <th>{{ t('supplier') }}</th>
          <th>{{ t('status') }}</th>
          <th>{{ t('orderedCost') }}</th>
          <th>{{ t('receivedCost') }}</th>
          <th>{{ t('createdAt') }}</th>
          <th>{{ t('expectedAt') }}</th>
          <th v-if="pending">{{ t('pending') }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="order in orders" :key="order.id">
          <td class="font-medium">{{ order.orderNo }}</td>
          <td class="break-words">{{ order.supplierName }}</td>
          <td><Badge :variant="statusVariants[order.status]">{{ t(order.status) }}</Badge></td>
          <td class="font-semibold tabular-nums">{{ money(order.totalCostCents) }}</td>
          <td class="tabular-nums">{{ money(order.receivedCostCents) }}</td>
          <td>{{ date(order.createdAt) }}</td>
          <td>{{ date(order.expectedAt) }}</td>
          <td v-if="pending">{{ outstanding(order) }}</td>
          <td>
            <TableAction :icon="EyeIcon" :label="t('details')"
              :disabled="disabled"
              :aria-label="`${t('details')} ${order.orderNo}`"
              @click="emit('open', order.id)" />
          </td>
        </tr>
      </tbody>
    </Table>
    <ul v-else class="table-scroll grid gap-3">
      <li v-for="order in orders" :key="order.id" class="grid gap-3 border p-3 text-sm">
        <div class="flex justify-between gap-3">
          <strong class="min-w-0 break-words">{{ order.orderNo }}</strong>
          <Badge :variant="statusVariants[order.status]">{{ t(order.status) }}</Badge>
        </div>
        <p class="break-words">{{ order.supplierName }}</p>
        <p v-if="pending" class="break-words">{{ t('pending') }}: {{ outstanding(order) }}</p>
        <p class="help">{{ t('expectedAt') }}: {{ date(order.expectedAt) }}</p>
        <p class="tabular-nums">
          {{ t('orderedCost') }} {{ money(order.totalCostCents) }} · {{ t('receivedCost') }}
          {{ money(order.receivedCostCents) }}
        </p>
        <div class="flex items-center justify-between gap-3">
          <span class="help">{{ date(order.createdAt) }}</span>
          <TableAction :icon="EyeIcon" :label="t('details')"
            :disabled="disabled"
            :aria-label="`${t('details')} ${order.orderNo}`"
            @click="emit('open', order.id)" />
        </div>
      </li>
    </ul>
  </template>
  <template v-else>
    <Table v-if="desktop" framed tabindex="0" :aria-label="t('suppliers')" class="border-collapse text-start">
      <thead>
        <tr>
          <th scope="col">{{ t('name') }}</th>
          <th scope="col">{{ t('code') }}</th>
          <th scope="col">{{ t('contact') }}</th>
          <th scope="col">{{ t('note') }}</th>
          <th scope="col">{{ t('status') }}</th>
          <th scope="col">{{ t('edit') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="record in suppliers" :key="record.id">
          <th scope="row" class="min-w-32 max-w-56 whitespace-normal break-words font-medium">{{ record.name }}</th>
          <td class="break-words">{{ record.code }}</td>
          <td class="min-w-28 max-w-56 whitespace-normal break-words">{{ record.contact || '—' }}</td>
          <td class="min-w-28 max-w-72 whitespace-normal break-words">{{ record.note || '—' }}</td>
          <td><Badge :variant="record.isActive ? 'success' : 'secondary'">{{ t(record.isActive ? 'enabled' : 'disabled') }}</Badge></td>
          <td><TableAction :disabled="disabled" :icon="Pencil" :label="t('edit')" :aria-label="`${t('edit')} ${record.name}`" @click="emit('edit', record)" /></td>
        </tr>
      </tbody>
    </Table>
    <ul v-else class="table-scroll grid gap-3 sm:grid-cols-2">
      <li v-for="record in suppliers" :key="record.id" class="grid gap-2 border p-3 text-sm">
        <div class="flex justify-between gap-3">
          <strong class="break-words">{{ record.name }}</strong>
          <span v-if="!record.isActive" class="help">{{ t('disabled') }}</span>
        </div>
        <p class="help break-words">{{ record.code }} · {{ record.contact }}</p>
        <p v-if="record.note" class="help break-words">{{ record.note }}</p>
        <TableAction :disabled="disabled" :icon="Pencil" :label="t('edit')"
          class="justify-self-end"
          :aria-label="`${t('edit')} ${record.name}`"
          @click="emit('edit', record)" />
      </li>
    </ul>
  </template>
</template>
<style scoped src="./purchasing.css"></style>
