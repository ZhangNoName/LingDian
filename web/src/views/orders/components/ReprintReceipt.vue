<script setup lang="ts">
import { ref } from 'vue'
import { Button } from '@lingdian/console-ui/button'
import { usePrinterLocale } from '@/local-printer/messages'
import { printOrderCopy } from '@/local-printer/service'

const props = defineProps<{ storeId: string; orderId: string }>()
const t = usePrinterLocale()
const busy = ref(false), result = ref<'queued' | 'copyFailed'>()
let requestId: string | undefined
async function reprint() {
  if (busy.value) return
  busy.value = true
  result.value = undefined
  try {
    requestId ??= crypto.randomUUID()
    await printOrderCopy(props.storeId, props.orderId, requestId)
    result.value = 'queued'
    requestId = undefined
  } catch { result.value = 'copyFailed' }
  finally { busy.value = false }
}
</script>
<template>
  <div class="flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" :disabled="busy" @click="reprint">{{ t('copy') }}</Button>
    <span v-if="result" role="status" class="text-sm" :class="{ 'text-destructive': result === 'copyFailed' }">{{ t(result) }}</span>
  </div>
</template>
