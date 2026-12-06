<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import DataActionButton from '@/components/DataActionButton.vue'
import { Disclosure } from '@lingdian/console-ui/collapsible'
import { computed, onBeforeUnmount, ref, watch, useId } from 'vue'
import type { InventoryItemContract, InventoryUsageRow, InventoryUsageView } from '@lingdian/contracts'
import { Button } from '@lingdian/console-ui/button'
import { Textarea } from '@lingdian/console-ui/textarea'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@lingdian/console-ui/dialog'
import { changeInventoryLifecycle, inventoryItemDetail } from '@/services/inventory'
import MaterialUsage from './MaterialUsage.vue'
import RelatedRecordDialog from './RelatedRecordDialog.vue'
import { useUsageLocale } from './usage-locale'
import { lifecycleError, useLifecycleLocale, type LifecycleKey } from './locale'
const formId = useId()
const props = defineProps<{ item?: InventoryItemContract; storeId: string; storeName: string }>(),
  emit = defineEmits<{ close: []; saved: [] }>()
const { locale, t } = useLifecycleLocale(),
  current = ref<InventoryItemContract>(),
  desired = ref(false),
  reason = ref(''),
  saving = ref(false),
  reading = ref(false),
  error = ref<LifecycleKey>()
const busy = computed(() => saving.value || reading.value),
  done = computed(() => current.value && (current.value.isActive !== false) === desired.value)
const { t: ut } = useUsageLocale()
const showUsage = ref(false),
  usageView = ref<InventoryUsageView>('RECIPES'),
  usagePage = ref(1),
  revision = ref(0),
  inspecting = ref<InventoryUsageRow>()
const relatedChanged = ref(false)
let sequence = 0
watch(
  () => props.item,
  (item) => {
    sequence++
    current.value = item
    desired.value = item?.isActive === false
    reason.value = ''
    error.value = undefined
    showUsage.value = false
    usageView.value = 'RECIPES'
    usagePage.value = 1
    inspecting.value = undefined
    relatedChanged.value = false
  },
  { immediate: true },
)
function close() {
  if (!busy.value && !inspecting.value) emit('close')
}
async function submit() {
  if (!current.value || busy.value || done.value) return
  saving.value = true
  error.value = undefined
  const token = sequence
  try {
    await changeInventoryLifecycle(props.storeId, current.value.id, {
      isActive: desired.value,
      expectedVersion: current.value.version,
      reason: reason.value.trim(),
    })
    if (token === sequence) {
      emit('saved')
      emit('close')
    }
  } catch (e) {
    if (token === sequence) error.value = lifecycleError(e)
  } finally {
    if (token === sequence) saving.value = false
  }
}
async function read() {
  if (!current.value || busy.value) return
  reading.value = true
  error.value = undefined
  const token = sequence
  try {
    const item = await inventoryItemDetail(props.storeId, current.value.id)
    if (token === sequence) {
      current.value = item
      if (done.value) emit('saved')
    }
  } catch (e) {
    if (token === sequence) error.value = lifecycleError(e)
  } finally {
    if (token === sequence) reading.value = false
  }
}
function usageChange(view: InventoryUsageView, page: number) {
  usageView.value = view
  usagePage.value = page
}
function inspect(row: InventoryUsageRow) {
  if (!busy.value) {
    relatedChanged.value = false
    inspecting.value = row
  }
}
async function finishInspect() {
  const token = sequence
  inspecting.value = undefined
  revision.value++
  await read()
  if (token !== sequence) return
  if (relatedChanged.value) {
    relatedChanged.value = false
    emit('saved')
  }
}
onBeforeUnmount(() => {
  sequence++
})
</script>
<template>
  <Dialog :open="!!item && !inspecting" @update:open="close"
    ><DialogContent
      class="h-[32rem] max-h-[90dvh] max-w-lg grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
      :close-label="t('close')"
      :close-disabled="busy"
      @escape-key-down="busy && $event.preventDefault()"
      @interact-outside="busy && $event.preventDefault()"
      ><DialogHeader class="min-w-0 pe-10"
        ><DialogTitle>{{ t(desired ? 'restoreTitle' : 'archiveTitle') }} · {{ current?.name }}</DialogTitle
        ><DialogDescription>{{ current?.code }} · {{ current?.unit }}</DialogDescription></DialogHeader
      >
      <DialogBody>
        <p class="text-sm leading-6 text-muted-foreground">
          {{ t(desired ? 'restoreHint' : 'archiveHint') }}
        </p>
        <ContentSkeleton v-if="reading" :label="t('reading')" layout="detail" :count="1" />
        <dl v-else-if="current" class="grid grid-cols-2 gap-3 border p-3 text-sm">
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('quantity') }}</dt>
            <dd class="mt-1 break-words tabular-nums">
              {{ current.quantity.toLocaleString(locale) }} {{ current.unit }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ t('reserved') }}</dt>
            <dd class="mt-1 break-words tabular-nums">
              {{ (current.reservedQuantity ?? 0).toLocaleString(locale) }} {{ current.unit }}
            </dd>
          </div>
        </dl>
        <p v-if="!desired" class="text-xs leading-5 text-muted-foreground">{{ t('conditions') }}</p>
        <p v-if="current?.lifecycleChangedAt" class="break-words text-xs leading-5 text-muted-foreground">
          {{ t('changed') }}: {{ new Date(current.lifecycleChangedAt).toLocaleString(locale) }} · {{ t('actor') }}:
          {{ current.lifecycleActorId }}<br />{{ current.lifecycleReason }}
        </p>
        <Disclosure v-model:open="showUsage" :disabled="busy">
          <template #label>{{ ut(showUsage ? 'hide' : 'show') }}</template>
          <MaterialUsage
            v-if="current"
            :item-id="current.id"
            :store-id="storeId"
            :store-name="storeName"
            :view="usageView"
            :page="usagePage"
            :disabled="busy"
            :revision="revision"
            @change="usageChange"
            @inspect="inspect"
          />
        </Disclosure>
        <p v-if="done" role="status" class="text-sm">{{ t('done') }}</p>
        <form :id="formId" v-else class="grid gap-4" @submit.prevent="submit">
          <label class="grid gap-2 text-sm"
            >{{ t('reason')
            }}<Textarea
              v-model="reason"
              required
              maxlength="240"
              rows="3"
              :disabled="busy"
              class="min-w-0 border bg-card px-3 py-2 text-sm"
            />
          </label>
          <p v-if="error" role="alert" class="text-sm leading-6 text-destructive">{{ t(error) }}</p>
        </form>
      </DialogBody>
      <div v-if="!done" class="flex flex-wrap justify-end gap-2">
        <DataActionButton v-if="error" action="refresh" :label="t(reading ? 'reading' : 'read')" :disabled="busy" @click="read" />
        <Button type="button" variant="ghost" :disabled="busy" @click="close">{{ t('cancel') }}</Button
        ><Button :form="formId" type="submit" :disabled="busy || !reason.trim()">{{
          t(saving ? 'saving' : desired ? 'confirmRestore' : 'confirmArchive')
        }}</Button>
      </div>
      <Button v-if="done" variant="outline" class="justify-self-end" @click="close">{{ t('close') }}</Button>
    </DialogContent></Dialog
  >
  <RelatedRecordDialog
    :record="inspecting"
    :store-id="storeId"
    :store-name="storeName"
    @close="finishInspect"
    @saved="relatedChanged = true"
  />
</template>
