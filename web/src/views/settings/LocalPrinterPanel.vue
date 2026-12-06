<script setup lang="ts">
import { ContentSkeleton } from '@lingdian/console-ui/skeleton'
import { onMounted, onBeforeUnmount, ref, useId } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { Textarea } from '@lingdian/console-ui/textarea'
import { Badge } from '@lingdian/console-ui/badge'
import { Switch } from '@lingdian/console-ui/switch'
import { Disclosure } from '@lingdian/console-ui/collapsible'
import DataActionButton from '@/components/DataActionButton.vue'
import { usePrinterLocale } from '@/local-printer/messages'
import { disconnectPrinter, pairPrinter, printerStatus, saveReceiptFooter, setAutoPrint, testPrinter, type PrinterStatus } from '@/local-printer/service'

const props = defineProps<{ storeId: string }>()
const emit = defineEmits<{ busy: [value: boolean] }>()
const t = usePrinterLocale()
const state = ref<PrinterStatus>()
const footerId = useId()
const footerDraft = ref<string>()
const footerSaved = ref(false)
const busy = ref(false), error = ref(false), failedLoad = ref(false), downloaded = ref(false), confirming = ref(false)
let mounted = true, sequence = 0, requestId: string | undefined, poll: ReturnType<typeof setInterval>
async function load() {
  const current = ++sequence
  try {
    const result = await printerStatus(props.storeId)
    if (mounted && current === sequence) { state.value = result; failedLoad.value = false }
  } catch { if (mounted && current === sequence) failedLoad.value = true }
}
onMounted(() => {
  void load()
  poll = setInterval(() => { if (!document.hidden && !busy.value) void load() }, 6000)
})
onBeforeUnmount(() => { mounted = false; clearInterval(poll) })
async function act(work: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  emit('busy', true)
  error.value = false
  try { await work(); if (mounted) await load() }
  catch { if (mounted) error.value = true }
  finally { busy.value = false; emit('busy', false) }
}
async function saveFooter() {
  if (footerDraft.value === undefined) return
  const result = await saveReceiptFooter(props.storeId, footerDraft.value)
  if (mounted && state.value) {
    ++sequence
    state.value = { ...state.value, footer: result.footer }
    footerDraft.value = undefined
    footerSaved.value = true
  }
}
function editFooter(value: string | number) {
  footerDraft.value = String(value)
  footerSaved.value = false
}
async function download() {
  const { downloadPrinterAssistant } = await import('@/local-printer/download')
  const { ticket } = await pairPrinter(props.storeId)
  if (mounted) { downloadPrinterAssistant(props.storeId, ticket); downloaded.value = true }
}
async function test() {
  requestId ??= crypto.randomUUID()
  await testPrinter(props.storeId, requestId)
  requestId = undefined
}
async function disconnect() {
  await disconnectPrinter(props.storeId)
  confirming.value = false
  downloaded.value = false
}
</script>
<template>
  <section class="grid min-w-0 gap-3">
    <div class="flex items-center justify-between gap-3">
      <h4 class="text-sm font-medium">{{ t('title') }}</h4>
      <Badge v-if="state" :variant="state.online ? 'success' : 'secondary'">{{ t(state.printerName ? state.online ? 'online' : 'offline' : 'unbound') }}</Badge>
    </div>
    <ContentSkeleton v-if="!state && !failedLoad" :label="t('loading')" layout="form" :count="2" />
    <div v-if="failedLoad" role="alert" class="flex items-center gap-2 text-sm text-destructive">
      {{ t('loadFailed') }} <DataActionButton action="refresh" :label="t('retry')" @click="load" />
    </div>
    <template v-if="state">
      <p v-if="state.printerName" class="break-all text-sm">{{ state.printerName }}</p>
      <label class="flex items-center justify-between gap-2 text-sm">
        {{ t('auto') }} <Switch :aria-label="t('auto')" :model-value="state.autoPrint" :disabled="busy || !state.printerName" @update:model-value="value => act(() => setAutoPrint(storeId, value))" />
      </label>
      <p v-if="state.printerName && !state.online" class="text-sm text-muted-foreground">{{ t('offlineQueue') }}</p>
      <Button type="button" variant="outline" size="sm" class="justify-self-start" :disabled="busy || !state.printerName" @click="act(test)">{{ t('test') }}</Button>
      <p v-if="state.latest" role="status" class="break-words text-sm text-muted-foreground">
        {{ t('last') }} · {{ t(state.latest.kind) }} {{ state.latest.orderNo }} · {{ t(state.latest.status) }}
      </p>
      <form class="grid gap-2" @submit.prevent="act(saveFooter)">
        <label :for="footerId" class="text-sm font-medium">{{ t('footer') }}</label>
        <Textarea :id="footerId" :model-value="footerDraft ?? state.footer" :placeholder="t('footerExample')"
          :maxlength="200" :rows="3" :disabled="busy" @update:model-value="editFooter" />
        <div class="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant="outline" :disabled="busy || footerDraft === undefined || footerDraft === state.footer">{{ t('saveFooter') }}</Button>
          <span v-if="footerSaved" role="status" class="text-sm text-muted-foreground">{{ t('footerSaved') }}</span>
        </div>
      </form>
      <Disclosure>
        <template #label>{{ t(state.printerName ? 'replace' : 'setup') }}</template>
        <div class="grid gap-2 text-sm">
          <p>{{ t('guide') }}</p>
          <p v-if="state.printerName">{{ t('replacing') }}</p>
          <p class="text-muted-foreground">{{ t('expires') }}</p>
          <Button type="button" variant="outline" size="sm" class="justify-self-start" :disabled="busy" @click="act(download)">{{ t('download') }}</Button>
          <span v-if="downloaded" role="status">{{ t('downloaded') }}</span>
          <Button v-if="state.printerName && !confirming" type="button" variant="ghost" size="sm" class="justify-self-start" @click="confirming = true">{{ t('disconnect') }}</Button>
          <div v-if="confirming" class="grid gap-2">
            <p>{{ t('confirmDisconnect') }}</p>
            <div class="flex gap-2">
              <Button size="sm" variant="destructive" :disabled="busy" @click="act(disconnect)">{{ t('disconnect') }}</Button>
              <Button size="sm" variant="outline" :disabled="busy" @click="confirming = false">{{ t('cancel') }}</Button>
            </div>
          </div>
        </div>
      </Disclosure>
    </template>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ t('failed') }}</p>
  </section>
</template>
